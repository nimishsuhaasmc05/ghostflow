export const getStats = async () => {
  const res = await fetch('/api/v1/admin/stats');
  return res.json();
};
