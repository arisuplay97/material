declare module 'shpjs' {
  const shpjs: (input: ArrayBuffer | Uint8Array) => Promise<unknown>;
  export default shpjs;
}
