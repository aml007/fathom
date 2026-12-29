export const TAU = Math.PI * 2;

export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const randomBetween = (min, max) => min + Math.random() * (max - min);

export const pick = (items) => items[Math.floor(Math.random() * items.length)];
