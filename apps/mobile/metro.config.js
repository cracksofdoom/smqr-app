const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const smqrCore = path.resolve(__dirname, '../../packages/smqr');

/**
 * The shared SMQR library lives in packages/smqr. Metro watches it and resolves its TypeScript source,
 * so the app and the API run the same verifier code.
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  watchFolders: [smqrCore],
  resolver: {
    unstable_enablePackageExports: true,
    unstable_conditionNames: ['react-native', 'require', 'default'],
    nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
    extraNodeModules: { '@smqr/core': smqrCore },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
