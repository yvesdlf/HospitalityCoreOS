// A number box that lets a person type (lib/number-draft.ts says why).
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { parseDraft, showNumber, type NumberRule } from "@/lib/number-draft";

type Props = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type" | "min" | "max"> & NumberRule & {
  value: number | null | undefined;
  onValueChange: (n: number) => void;
  /** Shown when the number is 0 and the box should read empty (an ingredient not weighed yet). */
  blankWhenZero?: boolean;
  /** Blank is a meaning of its own (a par of "not tracked", not 0). */
  onBlank?: () => void;
};

export function NumberInput({ value, onValueChange, min, max, integer, blankWhenZero, onBlank, onBlur, onFocus, ...rest }: Props) {
  const shown = (n: number | null | undefined) => (blankWhenZero && n === 0 ? "" : showNumber(n));
  const [text, setText] = useState(shown(value));
  const editing = useRef(false);

  // A change from outside (a reload, a scale) shows unless the person is typing.
  useEffect(() => {
    if (!editing.current) setText(shown(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <Input
      {...rest}
      type="text"
      inputMode={integer ? "numeric" : "decimal"}
      value={text}
      onFocus={(e) => { editing.current = true; onFocus?.(e); }}
      onChange={(e) => {
        setText(e.target.value);
        if (onBlank && e.target.value.trim() === "") { onBlank(); return; }
        const n = parseDraft(e.target.value, { min, max, integer });
        if (n !== null) onValueChange(n);
      }}
      onBlur={(e) => {
        editing.current = false;
        // Half-typed or out of range goes back to the last good number.
        if (!(onBlank && text.trim() === "") && parseDraft(text, { min, max, integer }) === null) setText(shown(value));
        onBlur?.(e);
      }}
      aria-invalid={text.trim() !== "" && parseDraft(text, { min, max, integer }) === null ? true : undefined}
    />
  );
}
