import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePasswordStrength,
  validateSignInForm,
  validateSignUpForm,
} from './authRules';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './authServer';

test('evaluatePasswordStrength scores weak and strong passwords correctly', () => {
  assert.equal(evaluatePasswordStrength('').score, 0);
  assert.ok(evaluatePasswordStrength('abc').score <= 1);
  assert.ok(evaluatePasswordStrength('Moderai#2026!').score >= 4);
});

test('validateSignUpForm catches short names, bad emails, weak passwords, and mismatches', () => {
  assert.ok(validateSignUpForm({ name: 'A', email: 'a@b.com', password: 'Password1', confirmPassword: 'Password1' }));
  assert.ok(validateSignUpForm({ name: 'Arjun', email: 'bad-email', password: 'Password1', confirmPassword: 'Password1' }));
  assert.ok(validateSignUpForm({ name: 'Arjun', email: 'a@b.com', password: 'short', confirmPassword: 'short' }));
  assert.ok(validateSignUpForm({ name: 'Arjun', email: 'a@b.com', password: 'PasswordOnly', confirmPassword: 'PasswordOnly' }));
  assert.ok(validateSignUpForm({ name: 'Arjun', email: 'a@b.com', password: 'Password1', confirmPassword: 'Password2' }));
  assert.equal(validateSignUpForm({ name: 'Arjun Nair', email: 'a@b.com', password: 'Password1', confirmPassword: 'Password1' }), null);
});

test('validateSignInForm requires email and non-empty password', () => {
  assert.ok(validateSignInForm({ email: 'nope', password: 'x' }));
  assert.ok(validateSignInForm({ email: 'user@example.com', password: '' }));
  assert.equal(validateSignInForm({ email: 'user@example.com', password: 'Password1' }), null);
});

test('hashPassword and verifyPassword use salted scrypt safely', () => {
  const h1 = hashPassword('ModeraiSecure99!');
  const h2 = hashPassword('ModeraiSecure99!');
  assert.notEqual(h1, h2); // unique random salt per hash
  assert.equal(verifyPassword('ModeraiSecure99!', h1), true);
  assert.equal(verifyPassword('WrongPassword99!', h1), false);
  assert.equal(verifyPassword('ModeraiSecure99!', 'malformed'), false);
});

test('signSessionToken and verifySessionToken reject tampering and expiry', () => {
  const secret = 'test-signing-secret-value';
  const token = signSessionToken(
    { sub: 'usr-1', email: 'a@b.com', name: 'Arjun', role: 'Lead Moderator' },
    secret,
    60
  );
  const decoded = verifySessionToken(token, secret);
  assert.equal(decoded?.email, 'a@b.com');
  assert.equal(decoded?.role, 'Lead Moderator');

  assert.equal(verifySessionToken(`${token}x`, secret), null);
  assert.equal(verifySessionToken(token, 'other-secret'), null);
  assert.equal(verifySessionToken(token, secret, Math.floor(Date.now() / 1000) + 120), null);
});
