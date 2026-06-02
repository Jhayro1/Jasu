import { Check, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  applyTheme,
  customColorFields,
  defaultCustomTheme,
  getStoredCustomTheme,
  getStoredThemeId,
  isHexColor,
  normalizeCustomTheme,
  themePresets,
  type CustomThemeInput,
  type ThemeId,
} from '../theme';

interface ThemePanelProps {
  open: boolean;
  onClose: () => void;
}

export function ThemePanel({ open, onClose }: ThemePanelProps) {
  const [selectedTheme, setSelectedTheme] = useState<ThemeId>(() => getStoredThemeId());
  const [customTheme, setCustomTheme] = useState<CustomThemeInput>(() => getStoredCustomTheme());
  const customHasInvalidColor = useMemo(
    () => customColorFields.some(field => !isHexColor(customTheme[field.key])),
    [customTheme],
  );

  useEffect(() => {
    if (!open) return;
    setSelectedTheme(getStoredThemeId());
    setCustomTheme(getStoredCustomTheme());
  }, [open]);

  if (!open) return null;

  const selectTheme = (theme: ThemeId) => {
    setSelectedTheme(theme);
    applyTheme(theme, theme === 'custom' ? customTheme : undefined);
  };

  const updateCustomColor = (key: keyof CustomThemeInput, value: string) => {
    const next = { ...customTheme, [key]: value };
    setCustomTheme(next);
    setSelectedTheme('custom');
    if (customColorFields.every(field => isHexColor(next[field.key]))) {
      applyTheme('custom', next);
    }
  };

  const resetCustomTheme = () => {
    setCustomTheme(defaultCustomTheme);
    setSelectedTheme('custom');
    applyTheme('custom', defaultCustomTheme);
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <aside className="theme-panel" role="dialog" aria-modal="true" aria-label="Temas de Jasu">
        <div className="theme-panel__header">
          <div>
            <p className="eyebrow">Interface</p>
            <h2>Temas de Jasu</h2>
            <p>Ajusta la mesa de trabajo sin tocar tus conexiones.</p>
          </div>
          <button className="icon-button icon-button--square" type="button" title="Cerrar temas" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="theme-options" aria-label="Temas predefinidos">
          {themePresets.map(theme => (
            <button
              className={`theme-option${selectedTheme === theme.id ? ' is-active' : ''}`}
              key={theme.id}
              type="button"
              onClick={() => selectTheme(theme.id)}
            >
              <span className="theme-option__swatches" aria-hidden="true">
                {theme.swatches.map(color => (
                  <span key={color} style={{ background: color }} />
                ))}
              </span>
              <span className="theme-option__copy">
                <strong>{theme.name}</strong>
                <small>{theme.description}</small>
              </span>
              {selectedTheme === theme.id ? <Check size={15} /> : null}
            </button>
          ))}
          <button
            className={`theme-option theme-option--custom${selectedTheme === 'custom' ? ' is-active' : ''}`}
            type="button"
            onClick={() => selectTheme('custom')}
          >
            <span className="theme-option__swatches" aria-hidden="true">
              {customColorFields.slice(0, 3).map(field => (
                <span key={field.key} style={{ background: customTheme[field.key] }} />
              ))}
            </span>
            <span className="theme-option__copy">
              <strong>Personalizado</strong>
              <small>Coloca tus codigos HEX y Jasu los aplica en vivo.</small>
            </span>
            {selectedTheme === 'custom' ? <Check size={15} /> : null}
          </button>
        </div>

        <section className="custom-theme-editor" aria-label="Editor de colores personalizado">
          <div className="custom-theme-editor__header">
            <div>
              <span>
                <SlidersHorizontal size={14} />
                Personalizado
              </span>
              <p>Usa HEX como #101214. Los bordes, focos y transparencias se derivan automaticamente.</p>
            </div>
            <button className="secondary-action" type="button" onClick={resetCustomTheme}>
              <RotateCcw size={14} />
              Reset
            </button>
          </div>
          <div className="custom-color-grid">
            {customColorFields.map(field => {
              const value = customTheme[field.key];
              const invalid = !isHexColor(value);
              return (
                <label className={`custom-color-row${invalid ? ' has-error' : ''}`} key={field.key}>
                  <span>
                    <strong>{field.label}</strong>
                    <small>{field.help}</small>
                  </span>
                  <input
                    aria-label={`${field.label} swatch`}
                    type="color"
                    value={isHexColor(value) ? normalizeCustomTheme({ [field.key]: value })[field.key] : defaultCustomTheme[field.key]}
                    onChange={event => updateCustomColor(field.key, event.currentTarget.value)}
                  />
                  <input
                    aria-label={`${field.label} hex`}
                    value={value}
                    spellCheck={false}
                    onChange={event => updateCustomColor(field.key, event.currentTarget.value)}
                  />
                </label>
              );
            })}
          </div>
          {customHasInvalidColor ? <p className="custom-theme-editor__error">Hay colores invalidos. Usa formato #RRGGBB.</p> : null}
        </section>
      </aside>
    </div>
  );
}
