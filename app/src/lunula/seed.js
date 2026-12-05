// LUNULA — демо-справочники. Данные совпадают с worker/seed.sql.
// Реальные ID/секреты здесь не хранятся.

export const SERVICES = [
  { id: 1, slug: "classic", name: "Классический маникюр", durationMin: 30, priceRub: 1700, bufferMin: 15, sort: 10 },
  { id: 2, slug: "gel", name: "Маникюр + гель-лак", durationMin: 60, priceRub: 2900, bufferMin: 15, sort: 20 },
  { id: 3, slug: "spa", name: "Спа-маникюр", durationMin: 75, priceRub: 2900, bufferMin: 15, sort: 30 },
  { id: 4, slug: "japanese", name: "Японский маникюр", durationMin: 60, priceRub: 2600, bufferMin: 15, sort: 40 },
  { id: 5, slug: "pedicure", name: "Педикюр + покрытие лаком", durationMin: 60, priceRub: 3100, bufferMin: 15, sort: 50 },
  { id: 6, slug: "all-inclusive", name: "«Всё включено»", durationMin: 150, priceRub: 5900, bufferMin: 15, sort: 60 },
];

export const MASTERS = [
  { id: 1, slug: "anya", name: "Аня", role: "master", bio: "Чистые линии и спокойный темп.", sort: 10 },
  { id: 2, slug: "margo", name: "Марго", role: "master", bio: "Гель-лак и укрепление.", sort: 20 },
  { id: 3, slug: "kira", name: "Кира", role: "master", bio: "Уход, спа и японские техники.", sort: 30 },
];

export const MASTER_SERVICES = [
  ["anya", "classic"], ["anya", "gel"], ["anya", "spa"], ["anya", "japanese"], ["anya", "all-inclusive"],
  ["margo", "classic"], ["margo", "gel"], ["margo", "pedicure"], ["margo", "all-inclusive"],
  ["kira", "classic"], ["kira", "gel"], ["kira", "spa"], ["kira", "japanese"], ["kira", "pedicure"], ["kira", "all-inclusive"],
];

// Пн–Сб 10:00–21:00 (weekday: 0 = воскресенье).
export const DEFAULT_WORKING_HOURS = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  startMin: 600,
  endMin: 1260,
  active: true,
}));

export function seedRepository(repository) {
  const workingHours = [];
  for (const master of MASTERS) {
    for (const row of DEFAULT_WORKING_HOURS) {
      workingHours.push({ masterSlug: master.slug, ...row });
    }
  }
  repository.seed({
    services: SERVICES,
    masters: MASTERS,
    masterServices: MASTER_SERVICES,
    workingHours,
  });
}
