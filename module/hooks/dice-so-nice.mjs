import { SYSTEM_ID } from "../constants/constants.mjs";
import { configureEngravedDice } from "../dice/dice-so-nice-appearance.mjs";
import { shapes } from "../dice/dice-so-nice-shapes.mjs";

const MODULE_ID = "dice-so-nice";
const ENGRAVED_ID = "earthdawn-dice";
const CUSTOMIZABLE_ID = "earthdawn-dice-customizable";
const FONT = "Earthdawn Dice STL";
const GROUP = "Earthdawn";
const DICE_SIZES = [ 4, 6, 8, 10, 12, 20 ];
const ASSET_PATH = `systems/${SYSTEM_ID}/assets/dice-so-nice`;

/**
 * Register the customizable dice and, when supported, the engraved 3D dice.
 * @param {object} dice3d  The Dice So Nice API.
 * @param {Promise} [dependencies]  Dice So Nice and Three.js exports for the engraved dice.
 */
export async function registerDicePresets( dice3d, dependencies ) {
  dice3d.addSystem( {
    id:    CUSTOMIZABLE_ID,
    name:  game.i18n.localize( "ED.DiceSoNice.CustomizablePreset" ),
    group: GROUP
  } );

  for ( const size of DICE_SIZES ) {
    const type = `d${size}`;
    const labels = Array.from( { length: size - 1 }, ( _, index ) => String( index + 1 ) );
    labels.push( `${ASSET_PATH}/symbols/${type}.png` );
    dice3d.addDicePreset( { type, labels, system: CUSTOMIZABLE_ID } );
  }

  if ( !dependencies || typeof dice3d.addDiceShape !== "function" ) return;
  const loaded = await dependencies;
  if ( !loaded ) return;
  const [ { DiceSystem }, three ] = loaded;

  for ( const shape of Object.values( shapes ) ) {
    if ( !dice3d.addDiceShape( shape ) ) {
      console.warn( `${SYSTEM_ID} | Could not register dice shape ${shape.name}.` );
      return;
    }
  }

  const engraved = new DiceSystem(
    ENGRAVED_ID, game.i18n.localize( "ED.DiceSoNice.EngravedPreset" ), "default", GROUP
  );
  configureEngravedDice( engraved, three, ASSET_PATH );
  dice3d.addSystem( engraved );

  for ( const size of DICE_SIZES ) {
    const type = `d${size}`;
    dice3d.addDicePreset( {
      type,
      modelFile: `${ASSET_PATH}/models/${type}.glb`,
      system:     ENGRAVED_ID
    }, shapes[ type ]?.name );
  }
}

/**
 * Load the optional module API before Dice So Nice asks packages to register their dice.
 */
export default function diceSoNice() {
  Hooks.once( "init", () => {
    const module = game.modules.get( MODULE_ID );
    // The standalone add-on uses the same IDs to preserve saved appearances on migration.
    if ( !module?.active || game.modules.get( ENGRAVED_ID )?.active ) return;

    CONFIG.fontDefinitions[ FONT ] = {
      editor: true,
      fonts:  [ {
        urls:   [ foundry.utils.getRoute( `systems/${SYSTEM_ID}/fonts/earthdawn-dice-stl.ttf` ) ],
        weight: 400,
        style:  "normal"
      } ]
    };

    let dependencies;
    if ( !foundry.utils.isNewerVersion( "6.3.0", module.version ) ) {
      dependencies = Promise.all( [
        import( foundry.utils.getRoute( `modules/${MODULE_ID}/api.js` ) ),
        import( foundry.utils.getRoute( `modules/${MODULE_ID}/libs/three.module.min.js` ) )
      ] ).catch( error => {
        console.warn( `${SYSTEM_ID} | Could not load the optional engraved dice API.`, error );
        return null;
      } );
    }
    Hooks.once( "diceSoNiceReady", dice3d => registerDicePresets( dice3d, dependencies ) );
  } );
}
