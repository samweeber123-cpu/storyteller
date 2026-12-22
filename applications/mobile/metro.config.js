const { getSentryExpoConfig } = require("@sentry/react-native/metro")
const { getDefaultConfig } = require("expo/metro-config")
const { withUniwindConfig } = require("uniwind/metro")

const config = process.env.EXPO_PUBLIC_ENABLE_SENTRY
  ? getSentryExpoConfig(__dirname)
  : getDefaultConfig(__dirname)

const uniwindConfig = withUniwindConfig(config, {
  cssEntryFile: "./global.css",
})
const resolveWithUniwind = uniwindConfig.resolver.resolveRequest

// Uniwind replaces "react-native" with its own index, which has no
// AssetRegistry. Without it, expo-asset can't open bundled files.
uniwindConfig.resolver.resolveRequest = (context, moduleName, platform) => {
  const isFromExpoAsset = /[\\/]node_modules[\\/]expo-asset[\\/]/.test(
    context.originModulePath,
  )
  return moduleName === "react-native" && isFromExpoAsset
    ? context.resolveRequest(context, moduleName, platform)
    : resolveWithUniwind(context, moduleName, platform)
}

module.exports = uniwindConfig
