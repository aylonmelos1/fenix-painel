export function createService<T>(readDashboard: (user: T) => Promise<{ buildings: unknown }>) {
  return {
    async listBuildings(user: T) {
      const payload = await readDashboard(user);
      return { buildings: payload.buildings };
    }
  };
}
