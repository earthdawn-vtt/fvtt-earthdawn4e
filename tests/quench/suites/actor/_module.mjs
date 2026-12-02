import creation from "./creation.quench.mjs";
import characterGenerationSkills from "./character-generation-skills.quench.mjs";
// import properties from "./properties.mjs";

/**
 * Actor test suite.
 * @param context
 */
export default ( context ) => {
  creation( context );
  characterGenerationSkills( context );
  // properties(context);
};
