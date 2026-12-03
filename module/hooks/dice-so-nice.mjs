import { SYSTEM_ID } from "../constants/constants.mjs";
import { roundDiceEdges } from "../dice/dice-so-nice-geometry.mjs";
import { tintDiceSymbols } from "../dice/dice-so-nice-symbols.mjs";

const MODULE_ID = "dice-so-nice";
const CUSTOMIZABLE_ID = "earthdawn-dice-customizable";
const FONT = "Earthdawn Dice Font";
const GROUP = "Earthdawn";
const DICE_SIZES = [ 4, 6, 8, 10, 12, 20 ];
// Keep the IDs of the three retained strengths so saved appearances still work.
const CARVING_PRESETS = [ [ 1, 0.25 ], [ 3, 1.65 ], [ 5, 4.25 ] ];
const ASSET_PATH = `systems/${SYSTEM_ID}/assets/dice-so-nice`;
const SYMBOL_PATH = `${ASSET_PATH}/symbols`;

/**
 * Return the Dice So Nice 6.4.5 bloom flag to the normal pass if its compositor exits early.
 * @param {object} dice3d  The active Dice So Nice renderer API.
 */
function guardBloomPass( dice3d ) {
  const bloom = dice3d.uniforms?.globalBloom;
  if ( !bloom ) return;
  const descriptor = Object.getOwnPropertyDescriptor( bloom, "value" );
  if ( !descriptor?.configurable || !( "value" in descriptor ) ) return;

  // Both render passes are synchronous. If the compositor fails to clear the
  // shared flag, clear it before the board or preview renders its next frame.
  let value = 0;
  Object.defineProperty( bloom, "value", {
    configurable: true,
    enumerable:   descriptor.enumerable,
    get:          () => value,
    set:          next => {
      const startsBloom = value !== 1 && next === 1;
      value = next;
      if ( startsBloom ) queueMicrotask( () => { value = 0; } );
    }
  } );
}

/**
 * Register the customizable dice in three strengths of the Dice So Nice label relief.
 * @param {object} dice3d  The Dice So Nice API.
 * @param {object} api  The Dice So Nice system constructor.
 */
export function registerDicePresets( dice3d, { DiceSystem } ) {
  for ( const [ index, [ presetId, strength ] ] of CARVING_PRESETS.entries() ) {
    const depth = index + 1;
    const id = `${CUSTOMIZABLE_ID}-depth-${presetId}`;
    const name = game.i18n.format( "ED.DiceSoNice.DepthPreset", { depth } );
    const system = new DiceSystem( id, name, "default", GROUP );
    system.registerProcessMaterialCallback( ( _type, material ) => {
      if ( !material.normalMap ) return;
      // Dice So Nice puts the label height in a separate map for materials such as wood.
      const { userData } = material;
      if ( userData.detailNormalMap ) {
        userData.detailNormalScale = ( userData.detailNormalScale ?? 1 ) * strength;
      } else {
        material.normalScale?.multiplyScalar( strength );
      }
    } );
    dice3d.addSystem( system );

    dice3d.addDicePreset( { type: "dc", modelFile: `${ASSET_PATH}/gold-coin.glb`, system: id } );

    for ( const size of DICE_SIZES ) {
      const type = `d${size}`;
      const labels = Array.from( { length: size - 1 }, ( _, index ) => String( index + 1 ) );
      labels.push( `${SYMBOL_PATH}/${type}.png` );
      const preset = { type, labels, system: id };
      // The W4 draws image labels at reduced size to fit near each vertex.
      if ( size === 4 ) preset.labelScale = 1;
      if ( size === 6 ) preset.labelScale = 1.4;
      if ( size === 12 ) preset.labelScale = 1.28;
      dice3d.addDicePreset( preset );
    }
  }
}

/**
 * Load the API before Dice So Nice requests the system's presets.
 */
export default function diceSoNice() {
  Hooks.once( "init", () => {
    const module = game.modules.get( MODULE_ID );
    if ( !module?.active ) return;

    CONFIG.fontDefinitions[ FONT ] = {
      editor: true,
      fonts:  [ {
        urls:   [ foundry.utils.getRoute( `systems/${SYSTEM_ID}/fonts/earthdawn-dice-font.ttf` ) ],
        weight: 400,
        style:  "normal"
      } ]
    };

    const api = import( foundry.utils.getRoute( `modules/${MODULE_ID}/api.js` ) ).catch( error => {
      console.warn( `${SYSTEM_ID} | Could not load the dice material API.`, error );
      return undefined;
    } );
    Hooks.once( "diceSoNiceReady", async dice3d => {
      const diceApi = await api;
      if ( !diceApi?.DiceSystem ) return;

      if ( module.version === "6.4.5" ) guardBloomPass( dice3d );
      tintDiceSymbols( dice3d.DiceFactory, SYMBOL_PATH );
      roundDiceEdges( dice3d.DiceFactory, CUSTOMIZABLE_ID );
      registerDicePresets( dice3d, diceApi );
    } );
  } );
}
