import type { ReactNode } from 'react';

/** 带标签的一行表单 */
export function FieldRow({
  label,
  children,
  restore,
  onRestore,
  className = '',
}: {
  label: string;
  children: ReactNode;
  /** 单牌上下文里该属性项是否被单独改过 */
  restore?: boolean;
  onRestore?: () => void;
  className?: string;
}) {
  return (
    <div className={`field-row ${className}`}>
      <span className="field-label">
        {label}
        {restore && onRestore && (
          <button
            type="button"
            className="restore-btn"
            title="恢复为母版当前值"
            aria-label={`恢复${label}为母版值`}
            onClick={onRestore}
          >
            ↺
          </button>
        )}
      </span>
      <span className="field-control">{children}</span>
    </div>
  );
}

export function NumberInput({
  value,
  onChange,
  step = 1,
  min,
  max,
  disabled,
  ariaLabel,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <input
      type="number"
      className="num-input"
      value={Number.isFinite(value) ? value : ''}
      step={step}
      min={min}
      max={max}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => {
        const n = e.target.valueAsNumber;
        if (Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  return (
    <input
      type="text"
      className="text-input"
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function TextAreaInput({
  value,
  onChange,
  rows = 3,
  monospace = false,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  monospace?: boolean;
  ariaLabel?: string;
}) {
  return (
    <textarea
      className={`text-area ${monospace ? 'mono' : ''}`}
      value={value}
      rows={rows}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function SelectInput<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  return (
    <select
      className="select-input"
      value={String(value)}
      aria-label={ariaLabel}
      onChange={(e) => {
        const raw = e.target.value;
        const match = options.find((o) => String(o.value) === raw);
        if (match) onChange(match.value);
      }}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function toHex(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#000000';
}

export function ColorInput({
  value,
  onChange,
  allowNone = false,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  allowNone?: boolean;
  ariaLabel?: string;
}) {
  const isNone = value === 'none';
  return (
    <span className="color-input">
      <input
        type="color"
        className="color-swatch"
        value={toHex(value)}
        aria-label={ariaLabel ?? '颜色选择'}
        onChange={(e) => onChange(e.target.value)}
      />
      <input
        type="text"
        className="hex-input"
        value={isNone ? '无填充' : value}
        aria-label="颜色十六进制值"
        spellCheck={false}
        onChange={(e) => {
          const v = e.target.value.trim();
          if (v === 'none' || v === '无' || v === '无填充') onChange('none');
          else if (/^#?[0-9a-fA-F]{3,8}$/.test(v)) {
            onChange(v.startsWith('#') ? v : `#${v}`);
          }
        }}
      />
      {allowNone && (
        <button
          type="button"
          className={`none-btn ${isNone ? 'active' : ''}`}
          title="设为无填充 / 无描边"
          onClick={() => onChange(isNone ? '#2C5380' : 'none')}
        >
          无
        </button>
      )}
    </span>
  );
}

export function RangeNumber({
  value,
  onChange,
  min,
  max,
  step,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
}) {
  return (
    <span className="range-number">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.valueAsNumber)}
        aria-label="滑块"
      />
      <NumberInput value={value} onChange={onChange} step={step} min={min} max={max} />
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  return (
    <span className="segmented" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          className={value === o.value ? 'seg-active' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </span>
  );
}
