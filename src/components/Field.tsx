import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { fieldClass } from "./ui";

interface FieldProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  className?: string;
}

function Shell({ id, label, error, hint, optional, className, children }: FieldProps & { children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
        {optional && <span className="ml-1 font-normal text-muted">(optional)</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-sm text-danger">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1 text-sm text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

const aria = (id: string, error?: string, hint?: string) => ({
  "aria-invalid": error ? (true as const) : undefined,
  "aria-describedby": error ? `${id}-error` : hint ? `${id}-hint` : undefined,
});

const border = (error?: string) => (error ? "border-danger" : "");

export function TextField({ id, label, error, hint, optional, className, ...input }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Shell id={id} label={label} error={error} hint={hint} optional={optional} className={className}>
      <input id={id} {...aria(id, error, hint)} {...input} className={`${fieldClass} ${border(error)}`} />
    </Shell>
  );
}

export function SelectField({ id, label, error, hint, optional, className, children, ...select }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Shell id={id} label={label} error={error} hint={hint} optional={optional} className={className}>
      <select id={id} {...aria(id, error, hint)} {...select} className={`${fieldClass} ${border(error)}`}>
        {children}
      </select>
    </Shell>
  );
}

export function TextAreaField({ id, label, error, hint, optional, className, ...area }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Shell id={id} label={label} error={error} hint={hint} optional={optional} className={className}>
      <textarea id={id} {...aria(id, error, hint)} {...area} className={`${fieldClass} ${border(error)} h-auto min-h-24 py-2.5`} />
    </Shell>
  );
}
