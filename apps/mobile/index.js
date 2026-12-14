/**
 * @format
 */
import 'react-native-get-random-values'; // crypto.getRandomValues for nonces and idempotency keys
import { AppRegistry } from 'react-native';
import { name as appName } from './app.json';
import { SHOWCASE } from './src/dev/showcase.flag';

// Debug builds can boot into the screenshot showcase instead of the app (see src/dev/Showcase.tsx).
const root = __DEV__ && SHOWCASE ? () => require('./src/dev/Showcase').default : () => require('./src/App').default;
AppRegistry.registerComponent(appName, root);
