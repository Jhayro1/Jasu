use pgvault_api_contract::{
    ColumnSummary, ForeignKeySummary, IndexSummary, SchemaSummary, TableKind, TableSummary,
};
use sqlx::Row;

use crate::{CoreResult, PoolRegistry};

impl PoolRegistry {
    pub async fn schemas(&self, connection_id: &str) -> CoreResult<Vec<SchemaSummary>> {
        let pool = self.pool(connection_id).await?;
        let rows = sqlx::query(
            r#"
            select n.nspname as name, r.rolname as owner
            from pg_namespace n
            left join pg_roles r on r.oid = n.nspowner
            where n.nspname not in ('pg_catalog', 'information_schema')
              and n.nspname not like 'pg_toast%'
            order by n.nspname
            "#,
        )
        .fetch_all(&pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| SchemaSummary {
                name: row.get("name"),
                owner: row.try_get("owner").ok(),
            })
            .collect())
    }

    pub async fn tables(
        &self,
        connection_id: &str,
        schema: Option<String>,
    ) -> CoreResult<Vec<TableSummary>> {
        let pool = self.pool(connection_id).await?;
        let rows = sqlx::query(
            r#"
            select
              n.nspname as schema,
              c.relname as name,
              c.relkind::text as kind,
              coalesce(s.n_live_tup, c.reltuples, 0)::bigint as estimated_rows,
              coalesce(pg_size_pretty(pg_total_relation_size(c.oid)), '0 bytes') as total_size
            from pg_class c
            join pg_namespace n on n.oid = c.relnamespace
            left join pg_stat_user_tables s on s.relid = c.oid
            where c.relkind in ('r', 'v', 'm', 'f')
              and n.nspname not in ('pg_catalog', 'information_schema')
              and ($1::text is null or n.nspname = $1)
            order by n.nspname, c.relname
            "#,
        )
        .bind(schema)
        .fetch_all(&pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| TableSummary {
                schema: row.get("schema"),
                name: row.get("name"),
                kind: match row.get::<String, _>("kind").as_str() {
                    "v" => TableKind::View,
                    "m" => TableKind::MaterializedView,
                    "f" => TableKind::ForeignTable,
                    _ => TableKind::Table,
                },
                estimated_rows: row.get("estimated_rows"),
                total_size: row.get("total_size"),
            })
            .collect())
    }

    pub async fn columns(
        &self,
        connection_id: &str,
        schema: &str,
        table: &str,
    ) -> CoreResult<Vec<ColumnSummary>> {
        let pool = self.pool(connection_id).await?;
        let rows = sqlx::query(
            r#"
            select
              c.table_schema as schema,
              c.table_name as table,
              c.column_name as name,
              c.ordinal_position::int as ordinal,
              coalesce(c.udt_name, c.data_type) as type_name,
              c.is_nullable = 'YES' as nullable,
              c.column_default as default_value,
              exists (
                select 1
                from information_schema.table_constraints tc
                join information_schema.key_column_usage kcu
                  on kcu.constraint_name = tc.constraint_name
                 and kcu.constraint_schema = tc.constraint_schema
                where tc.constraint_type = 'PRIMARY KEY'
                  and kcu.table_schema = c.table_schema
                  and kcu.table_name = c.table_name
                  and kcu.column_name = c.column_name
              ) as is_primary_key,
              exists (
                select 1
                from information_schema.table_constraints tc
                join information_schema.key_column_usage kcu
                  on kcu.constraint_name = tc.constraint_name
                 and kcu.constraint_schema = tc.constraint_schema
                where tc.constraint_type = 'FOREIGN KEY'
                  and kcu.table_schema = c.table_schema
                  and kcu.table_name = c.table_name
                  and kcu.column_name = c.column_name
              ) as is_foreign_key,
              exists (
                select 1
                from information_schema.table_constraints tc
                join information_schema.key_column_usage kcu
                  on kcu.constraint_name = tc.constraint_name
                 and kcu.constraint_schema = tc.constraint_schema
                where tc.constraint_type = 'UNIQUE'
                  and kcu.table_schema = c.table_schema
                  and kcu.table_name = c.table_name
                  and kcu.column_name = c.column_name
              ) as is_unique
            from information_schema.columns c
            where c.table_schema = $1 and c.table_name = $2
            order by c.ordinal_position
            "#,
        )
        .bind(schema)
        .bind(table)
        .fetch_all(&pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| ColumnSummary {
                schema: row.get("schema"),
                table: row.get("table"),
                name: row.get("name"),
                ordinal: row.get("ordinal"),
                type_name: row.get("type_name"),
                nullable: row.get("nullable"),
                default_value: row.try_get("default_value").ok(),
                is_primary_key: row.get("is_primary_key"),
                is_foreign_key: row.get("is_foreign_key"),
                is_unique: row.get("is_unique"),
            })
            .collect())
    }

    pub async fn foreign_keys(&self, connection_id: &str) -> CoreResult<Vec<ForeignKeySummary>> {
        let pool = self.pool(connection_id).await?;
        let rows = sqlx::query(
            r#"
            select
              tc.constraint_name as name,
              kcu.table_schema as from_schema,
              kcu.table_name as from_table,
              kcu.column_name as from_column,
              ccu.table_schema as to_schema,
              ccu.table_name as to_table,
              ccu.column_name as to_column,
              rc.update_rule,
              rc.delete_rule
            from information_schema.table_constraints tc
            join information_schema.key_column_usage kcu
              on kcu.constraint_name = tc.constraint_name
             and kcu.constraint_schema = tc.constraint_schema
            join information_schema.referential_constraints rc
              on rc.constraint_name = tc.constraint_name
             and rc.constraint_schema = tc.constraint_schema
            join information_schema.constraint_column_usage ccu
              on ccu.constraint_name = rc.unique_constraint_name
             and ccu.constraint_schema = rc.unique_constraint_schema
            where tc.constraint_type = 'FOREIGN KEY'
              and tc.table_schema not in ('pg_catalog', 'information_schema')
            order by from_schema, from_table, name
            "#,
        )
        .fetch_all(&pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| ForeignKeySummary {
                name: row.get("name"),
                from_schema: row.get("from_schema"),
                from_table: row.get("from_table"),
                from_column: row.get("from_column"),
                to_schema: row.get("to_schema"),
                to_table: row.get("to_table"),
                to_column: row.get("to_column"),
                update_rule: row.get("update_rule"),
                delete_rule: row.get("delete_rule"),
            })
            .collect())
    }

    pub async fn indexes(
        &self,
        connection_id: &str,
        schema: &str,
        table: &str,
    ) -> CoreResult<Vec<IndexSummary>> {
        let pool = self.pool(connection_id).await?;
        let rows = sqlx::query(
            r#"
            select
              n.nspname as schema,
              t.relname as table,
              i.relname as name,
              am.amname as index_type,
              ix.indisunique as is_unique,
              ix.indisprimary as is_primary,
              pg_get_indexdef(i.oid) as definition,
              coalesce(
                array_agg(a.attname order by array_position(ix.indkey, a.attnum))
                  filter (where a.attname is not null),
                '{}'
              ) as columns
            from pg_index ix
            join pg_class i on i.oid = ix.indexrelid
            join pg_class t on t.oid = ix.indrelid
            join pg_namespace n on n.oid = t.relnamespace
            join pg_am am on am.oid = i.relam
            left join pg_attribute a on a.attrelid = t.oid and a.attnum = any(ix.indkey)
            where n.nspname = $1 and t.relname = $2
            group by n.nspname, t.relname, i.relname, am.amname, ix.indisunique, ix.indisprimary, i.oid
            order by ix.indisprimary desc, ix.indisunique desc, i.relname
            "#,
        )
        .bind(schema)
        .bind(table)
        .fetch_all(&pool)
        .await?;

        Ok(rows
            .into_iter()
            .map(|row| IndexSummary {
                schema: row.get("schema"),
                table: row.get("table"),
                name: row.get("name"),
                columns: row.get("columns"),
                index_type: row.get("index_type"),
                is_unique: row.get("is_unique"),
                is_primary: row.get("is_primary"),
                definition: row.get("definition"),
            })
            .collect())
    }
}
