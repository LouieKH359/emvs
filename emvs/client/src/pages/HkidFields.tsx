import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatHkid, hkidCheckCharacter, TEST_HKID } from "@emvs/shared";

export function readHkid(data: FormData): string {
  return formatHkid(String(data.get("hkidPrefix") ?? ""), String(data.get("hkidDigits") ?? ""), String(data.get("hkidCheck") ?? ""));
}

export function HkidFields({
  disabled = false,
  checkDigit = false,
  onComplete,
}: {
  disabled?: boolean;
  checkDigit?: boolean;
  onComplete?: (hkid: string) => void;
}) {
  const { t } = useTranslation();
  const digitsRef = useRef<HTMLInputElement>(null);
  const checkRef = useRef<HTMLInputElement>(null);
  const [prefix, setPrefix] = useState("");
  const [digits, setDigits] = useState("");
  const [check, setCheck] = useState("");
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  function onPrefix(event: React.FormEvent<HTMLInputElement>): void {
    const raw = event.currentTarget.value.toUpperCase().replace(/\s+/g, "");
    const pasted = raw.match(/^([A-Z]{1,2})(\d{6})\(?([0-9A])\)?$/);
    if (pasted) {
      setPrefix(pasted[1]);
      setDigits(pasted[2]);
      setCheck(pasted[3]);
      return;
    }
    const next = raw.replace(/[^A-Z]/g, "").slice(0, 2);
    setPrefix(next);
    if (next.length === 2) digitsRef.current?.focus();
  }

  function onDigits(event: React.FormEvent<HTMLInputElement>): void {
    const next = event.currentTarget.value.replace(/\D/g, "").slice(0, 6);
    setDigits(next);
    if (next.length === 6) checkRef.current?.focus();
  }

  function onCheck(event: React.FormEvent<HTMLInputElement>): void {
    setCheck(event.currentTarget.value.toUpperCase().replace(/[^0-9A]/g, "").slice(0, 1));
  }

  const complete = prefix.length > 0 && digits.length === 6 && check.length === 1;
  const expected = hkidCheckCharacter(prefix, digits);
  const shown = formatHkid(prefix, digits, check);
  const invalid = checkDigit && complete && shown !== TEST_HKID && expected !== check;

  useEffect(() => {
    if (complete && !invalid) onCompleteRef.current?.(shown);
  }, [complete, invalid, shown]);

  return (
    <div className="form-group">
      <span className="field-label" id="hkid-label">
        {t("hkid")}
        <span className="required-tag">*</span>
      </span>
      <div className="hkid-parts" role="group" aria-labelledby="hkid-label">
        <input
          name="hkidPrefix"
          aria-label={t("hkidPrefix")}
          maxLength={2}
          disabled={disabled}
          autoComplete="off"
          value={prefix}
          onInput={onPrefix}
        />
        <input
          ref={digitsRef}
          name="hkidDigits"
          aria-label={t("hkidDigits")}
          inputMode="numeric"
          maxLength={6}
          disabled={disabled}
          autoComplete="off"
          value={digits}
          onInput={onDigits}
        />
        <span className="hkid-paren" aria-hidden="true">(</span>
        <input
          ref={checkRef}
          name="hkidCheck"
          aria-label={t("hkidCheck")}
          maxLength={1}
          disabled={disabled}
          autoComplete="off"
          value={check}
          onInput={onCheck}
        />
        <span className="hkid-paren" aria-hidden="true">)</span>
      </div>
      {invalid ? <span className="helper-text hkid-invalid">{t("hkidInvalid")}</span> : null}
    </div>
  );
}
