// Minimal declarations for APIs present in Node 22+, Hermes (React Native) and browsers.
declare class TextEncoder { encode(input?: string): Uint8Array }
declare function btoa(data: string): string;
declare function atob(data: string): string;
declare var crypto: { getRandomValues<T extends ArrayBufferView>(array: T): T };
