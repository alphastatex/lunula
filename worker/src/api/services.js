// LUNULA — GET /api/services
export async function listServices(env) {
  const { results } = await env.DB.prepare(
    `SELECT id, slug, name_ru AS name,
            duration_min AS durationMin, price_rub AS priceRub,
            buffer_min AS bufferMin
       FROM services
      WHERE active = 1
      ORDER BY sort, id`,
  ).all();
  return results ?? [];
}
