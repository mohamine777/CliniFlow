export interface Clock {
  now(): Date;
}

export function createClock(): Clock {
  return {
    now(): Date {
      // Never allow a clock override in production.
      if (process.env.NODE_ENV !== 'production') {
        const override = process.env.TEST_CLOCK_ISO?.trim();
        if (override) {
          const parsed = new Date(override);
          if (!Number.isNaN(parsed.getTime())) {
            return parsed;
          }
        }
      }
      return new Date();
    },
  };
}
