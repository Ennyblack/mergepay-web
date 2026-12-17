"use client";

import { useState, useCallback } from "react";

export interface UseCurrencyInputOptions {
  initialValue?: string;
  maxDecimals?: number;
  onValueChange?: (value: string) => void;
}

/**
 * Custom hook for locale-agnostic currency input entry and formatting.
 * Handles locale decimal separator standardization (comma/dot) and controls decimal precision.
 */
export function useCurrencyInput({
  initialValue = "",
  maxDecimals = 7,
  onValueChange,
}: UseCurrencyInputOptions = {}) {
  const [value, setValue] = useState<string>(initialValue);

  const handleChange = useCallback(
    (input: string | React.ChangeEvent<HTMLInputElement>) => {
      const raw = typeof input === "string" ? input : input.target.value;
      // Normalize commas to dots for locale-agnostic entry
      let sanitized = raw.replace(/,/g, ".");

      // Allow only numbers and a single decimal point
      sanitized = sanitized.replace(/[^0-9.]/g, "");
      const parts = sanitized.split(".");
      if (parts.length > 2) {
        sanitized = `${parts[0]}.${parts.slice(1).join("")}`;
      }

      // Enforce max decimal places
      if (parts.length === 2 && parts[1].length > maxDecimals) {
        sanitized = `${parts[0]}.${parts[1].slice(0, maxDecimals)}`;
      }

      setValue(sanitized);
      onValueChange?.(sanitized);
    },
    [maxDecimals, onValueChange]
  );

  return {
    value,
    setValue: handleChange,
    bind: {
      value,
      onChange: handleChange,
      inputMode: "decimal" as const,
      autoComplete: "off",
    },
  };
}
