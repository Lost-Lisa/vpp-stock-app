// Lets CI stamp each Android build with a rising versionCode so a new APK installs over the old one.
module.exports = ({ config }) => {
  const build = Number(process.env.BUILD_NUMBER || 0);
  if (build > 0) config.android = { ...config.android, versionCode: 100 + build };
  return config;
};
