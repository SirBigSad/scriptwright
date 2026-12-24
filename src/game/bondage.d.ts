// The Yarn 2 runner the tests play the Yarn file with. It comes without types.
declare module '@mnbroatch/bondage' {
  export class Runner { load(text: string): void; run(node: string): Generator<unknown> }
  const bondage: { Runner: new () => Runner };
  export default bondage;
}
