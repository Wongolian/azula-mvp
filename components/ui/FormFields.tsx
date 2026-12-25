"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Eye, EyeOff } from "lucide-react";

interface FormFieldProps {
  id: string;
  label: string;
  required?: boolean;
  labelAction?: ReactNode;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}

export function FormField({
  id,
  label,
  required = false,
  labelAction,
  hint,
  error,
  children,
}: FormFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
        >
          {label}
          {required && <span className="ml-0.5 text-rose-500">*</span>}
        </label>
        {labelAction}
      </div>
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-[11px] font-medium text-rose-600 dark:text-rose-400"
        >
          {error}
        </p>
      ) : hint ? (
        <p
          id={`${id}-hint`}
          className="text-[11px] text-zinc-500 dark:text-zinc-400"
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface FormSectionProps {
  title: string;
  description?: string;
  badge?: ReactNode;
  children: ReactNode;
}

export function FormSection({
  title,
  description,
  badge,
  children,
}: FormSectionProps) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-zinc-200/70 bg-zinc-50/50 p-4 dark:border-zinc-800/70 dark:bg-zinc-950/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-[13px] font-semibold text-zinc-950 dark:text-zinc-100">
            {title}
          </h3>
          {description && (
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {description}
            </p>
          )}
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}

interface TextInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  leadingIcon?: ReactNode;
  mono?: boolean;
  invalid?: boolean;
}

const INPUT_BASE =
  "w-full rounded-lg border bg-white py-2 text-[13px] text-zinc-950 placeholder-zinc-400 shadow-2xs transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-950/80 dark:text-white dark:placeholder-zinc-500";

const INPUT_VALID =
  "border-zinc-200 hover:border-zinc-300 focus:border-blue-500 focus:ring-blue-500/20 dark:border-zinc-700/90 dark:hover:border-zinc-600 dark:focus:border-blue-500";

const INPUT_INVALID =
  "border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/20";

export function TextInput({
  leadingIcon,
  mono = false,
  invalid = false,
  className = "",
  ...props
}: TextInputProps) {
  if (!leadingIcon) {
    return (
      <input
        aria-invalid={invalid || undefined}
        className={`${INPUT_BASE} ${invalid ? INPUT_INVALID : INPUT_VALID} ${
          mono ? "font-mono" : ""
        } px-3 ${className}`}
        {...props}
      />
    );
  }

  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 dark:text-zinc-500">
        {leadingIcon}
      </span>
      <input
        aria-invalid={invalid || undefined}
        className={`${INPUT_BASE} ${invalid ? INPUT_INVALID : INPUT_VALID} ${
          mono ? "font-mono" : ""
        } pl-9 pr-3 ${className}`}
        {...props}
      />
    </div>
  );
}

interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  invalid?: boolean;
}

export function PasswordInput({
  invalid = false,
  className = "",
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        type={visible ? "text" : "password"}
        aria-invalid={invalid || undefined}
        className={`${INPUT_BASE} ${invalid ? INPUT_INVALID : INPUT_VALID} pl-3 pr-9 ${className}`}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      >
        {visible ? (
          <EyeOff className="h-3.5 w-3.5" />
        ) : (
          <Eye className="h-3.5 w-3.5" />
        )}
      </button>
    </div>
  );
}

interface SelectInputProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export function SelectInput({
  invalid = false,
  className = "",
  children,
  ...props
}: SelectInputProps) {
  return (
    <div className="relative">
      <select
        aria-invalid={invalid || undefined}
        className={`${INPUT_BASE} ${
          invalid ? INPUT_INVALID : INPUT_VALID
        } appearance-none pl-3 pr-9 ${className}`}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400 dark:text-zinc-500" />
    </div>
  );
}

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
}

export function SegmentedControl<T extends string>({
  label,
  value,
  onChange,
  options,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex w-full rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-950"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={`rubber-press flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              active
                ? "bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-white"
                : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface SwitchFieldProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}

export function SwitchField({
  id,
  checked,
  onChange,
  label,
  description,
}: SwitchFieldProps) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
      <div className="flex flex-col gap-0.5">
        <label
          htmlFor={id}
          className="cursor-pointer text-xs font-medium text-zinc-800 dark:text-zinc-200"
        >
          {label}
        </label>
        {description && (
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {description}
          </span>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-zinc-950 ${
          checked
            ? "border-blue-600 bg-blue-600"
            : "border-zinc-300 bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-2xs transition-transform ${
            checked ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}
