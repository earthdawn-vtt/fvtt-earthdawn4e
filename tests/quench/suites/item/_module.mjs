import constraints from "./constraints.quench.mjs";

/**
 * Register the Item test batch.
 * @param {object} context The Quench test context.
 */
export default ( context ) => {
  constraints( context );
};
export { default } from "./thread-rank-text.quench.mjs";
