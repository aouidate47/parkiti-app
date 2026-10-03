// Invalidate asynchronous watch setup when navigation stops or the screen exits.
// Expo may resolve watchPositionAsync after cleanup has already run.
export function createLocationTracker(location) {
  const slots = new Map();
  let disposed = false;
  const stop = (name) => {
    const old = slots.get(name);
    slots.delete(name);
    old?.subscription?.remove();
  };
  return {
    stop,
    async start(name, options, callback) {
      if (disposed) return null;
      stop(name);
      const slot = {};
      slots.set(name, slot);
      try {
        const subscription = await location.watchPositionAsync(options, (value) => {
          if (!disposed && slots.get(name) === slot) callback(value);
        });
        if (disposed || slots.get(name) !== slot) {
          subscription.remove();
          return null;
        }
        slot.subscription = subscription;
        return subscription;
      } catch (error) {
        if (slots.get(name) !== slot || disposed) return null;
        slots.delete(name);
        throw error;
      }
    },
    dispose() {
      disposed = true;
      for (const name of slots.keys()) stop(name);
    },
  };
}
