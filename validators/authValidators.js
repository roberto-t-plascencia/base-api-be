import { body } from 'express-validator';
import * as UserModule from '../models/User.js';

const User = UserModule.default ?? UserModule.User;
if (!User) {
  throw new Error("User model not exported as default or named 'User' from ../models/User.js");
}

function strongPw(value) {
  if (typeof value !== 'string') return false;
  return (
    value.length >= 8 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /\d/.test(value) &&
    /[^A-Za-z0-9]/.test(value) &&
    !/\s/.test(value)
  );
}

export const registerRules = [
  body('firstName').trim().isLength({ min: 1, max: 100 }).withMessage('firstName is required'),
  body('lastName').trim().isLength({ min: 1, max: 100 }).withMessage('lastName is required'),

  body('email')
    .trim()
    .isEmail().withMessage('Valid email required')
    .normalizeEmail()
    .custom(async (email) => {
      const exists = await User.findOne({ email });
      if (exists) throw new Error('Email already in use');
      return true;
    }),

  body('password')
    .custom(strongPw)
    .withMessage('Password must be ≥12 chars and include upper, lower, number, and symbol (no spaces).'),

  body('confirmPassword')
    .custom((val, { req }) => val === req.body.password)
    .withMessage('confirmPassword must match password'),
];

export const loginRules = [
  body('email').trim().isEmail().withMessage('Valid email required').normalizeEmail(),
  body('password').isString().isLength({ min: 1 }).withMessage('Password is required'),
];

export const changePasswordRules = [
  body('oldPassword').isString().isLength({ min: 1 }).withMessage('oldPassword is required'),
  body('newPassword').custom(strongPw)
    .withMessage('New password must be ≥12 chars and include upper, lower, number, and symbol (no spaces).'),
  body('confirmNewPassword').optional().custom((v, { req }) => v === req.body.newPassword)
    .withMessage('confirmNewPassword must match newPassword'),
];
