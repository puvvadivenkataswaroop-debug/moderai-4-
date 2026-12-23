export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too weak' | 'Weak' | 'Fair' | 'Strong' | 'Very strong';
  color: string;
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= 8,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  if (!password) {
    return { score: 0, label: 'Too weak', color: '#64748B', checks };
  }

  let points = 0;
  if (checks.minLength) points++;
  if (checks.hasUpper && checks.hasLower) points++;
  if (checks.hasNumber) points++;
  if (checks.hasSymbol) points++;
  if (password.length >= 12 && points >= 3) points = 4;

  const score = Math.max(0, Math.min(4, points)) as 0 | 1 | 2 | 3 | 4;
  const meta: Record<0 | 1 | 2 | 3 | 4, { label: PasswordStrengthResult['label']; color: string }> = {
    0: { label: 'Too weak', color: '#EF4444' },
    1: { label: 'Weak', color: '#EF4444' },
    2: { label: 'Fair', color: '#F59E0B' },
    3: { label: 'Strong', color: '#22C55E' },
    4: { label: 'Very strong', color: '#22D3EE' },
  };

  return { score, ...meta[score], checks };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

export function validateSignUpForm(input: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): string | null {
  const name = input.name.trim();
  if (name.length < 2) {
    return 'Full name must be at least 2 characters long.';
  }
  if (!isValidEmail(input.email)) {
    return 'Please enter a valid email address.';
  }
  if (input.password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Za-z]/.test(input.password) || !/\d/.test(input.password)) {
    return 'Password must include both letters and at least one number.';
  }
  if (input.password !== input.confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

export function validateSignInForm(input: {
  email: string;
  password: string;
}): string | null {
  if (!isValidEmail(input.email)) {
    return 'Please enter a valid email address.';
  }
  if (!input.password) {
    return 'Please enter your password.';
  }
  return null;
}
