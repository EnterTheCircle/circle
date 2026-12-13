// Dynamic Expo config (EAS project wiring). No public website / baseUrl.
// Bake the live API into every bundle so EAS Update cannot drop OTP.
if (!process.env.EXPO_PUBLIC_API_URL) {
  process.env.EXPO_PUBLIC_API_URL = 'https://circle-api-uk0t.onrender.com';
}

const appJson = require('./app.json');

const experiments = {
  ...appJson.expo.experiments,
  typedRoutes: true,
};
delete experiments.baseUrl;

module.exports = {
  expo: {
    ...appJson.expo,
    slug: 'mycircle',
    owner: 'suryakhannanyc',
    experiments,
    extra: {
      ...(appJson.expo.extra || {}),
      eas: {
        ...(appJson.expo.extra && appJson.expo.extra.eas ? appJson.expo.extra.eas : {}),
        // @suryakhannanyc/mycircle — must not point at Make It Happen
        projectId: '389caa42-fa24-47e0-ac75-3f2a684ef7c4',
      },
    },
  },
};
