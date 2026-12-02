export type FieldError = {
  code: string;
  messageZh: string;
  messageEn: string;
};

export function passwordError(password: string, confirm: string): FieldError | null {
  if (password !== confirm) {
    return {
      code: "password_mismatch",
      messageZh: "兩次輸入的密碼不相同。",
      messageEn: "The two passwords do not match.",
    };
  }
  const longEnough = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  if (!longEnough || !hasUpper || !hasLower || !hasDigit || !hasSpecial) {
    return {
      code: "password_weak",
      messageZh: "密碼至少 8 個字符，並須包含一個英文大寫字母、一個英文小寫字母、一個數字和一個特殊字符。",
      messageEn: "Use at least 8 characters, with an uppercase letter, a lowercase letter, a digit and a special character.",
    };
  }
  return null;
}
