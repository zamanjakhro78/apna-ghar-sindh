document.addEventListener('DOMContentLoaded', async function () {
  try {
    const p = await api.get('/properties?limit=1');
    document.getElementById('aboutListings').textContent = formatNumber(p.pagination.total);
  } catch (e) {}
  try {
    const c = await api.get('/cities');
    document.getElementById('aboutCities').textContent = (c.data || []).length;
  } catch (e) {}
  try {
    const a = await api.get('/agents');
    document.getElementById('aboutAgents').textContent = (a.data || []).length;
  } catch (e) {}
});
