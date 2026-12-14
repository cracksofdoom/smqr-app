module.exports = {
  presets: ['module:@react-native/babel-preset'],
  // Reanimated 4 (used by @xaui/native) needs the worklets plugin, and it must stay last.
  plugins: ['react-native-worklets/plugin'],
};
