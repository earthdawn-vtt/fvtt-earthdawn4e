import edRollTests from "./ed-roll.quench.mjs";
import stepTableTests from "./step-table.quench.mjs";

/**
 * Dice test suite.
 * @param context
 */
export default ( context ) => {
  stepTableTests( context );
  edRollTests( context );
};
