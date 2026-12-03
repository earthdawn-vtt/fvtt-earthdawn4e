/* Test Instructions
 * Simulate Foundry initialization and the Dice So Nice API.
 * Verify optional activation, preset paths, result labels, and engraved texture settings.
 */
import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import diceSoNice, { registerDicePresets } from "../../module/hooks/dice-so-nice.mjs";

const moduleId = "dice-so-nice";
const engravedId = "earthdawn-dice";
const customizableId = "earthdawn-dice-customizable";
const assetPath = "systems/ed4e/assets/dice-so-nice";
const sizes = [ 4, 6, 8, 10, 12, 20 ];

describe( "Earthdawn dice presets", () => {
  let modules; let dice3d; let hooks;

  beforeEach( () => {
    modules = new Map();
    hooks = new Map();
    dice3d = {
      addSystem:     vi.fn(),
      addDiceShape:  vi.fn( () => true ),
      addDicePreset: vi.fn()
    };
    vi.stubGlobal( "game", { modules, i18n: { localize: key => key } } );
    vi.stubGlobal( "Hooks", { once: ( name, callback ) => hooks.set( name, callback ) } );
    vi.stubGlobal( "CONFIG", { fontDefinitions: {} } );
    vi.stubGlobal( "foundry", {
      utils: {
        getRoute:       name => `/foundry/${name}`,
        isNewerVersion: () => true
      }
    } );
  } );

  afterEach( () => {
    // cspell:words unstub
    vi.unstubAllGlobals();
  } );

  it( "does not register duplicate presets when the add-on is active", () => {
    modules.set( moduleId, { active: true } );
    modules.set( engravedId, { active: true } );
    diceSoNice();
    hooks.get( "init" )();
    expect( hooks.has( "diceSoNiceReady" ) ).toBe( false );
    expect( CONFIG.fontDefinitions ).toEqual( {} );
  } );

  it( "loads no Dice So Nice font or hook when the module is disabled", () => {
    diceSoNice();
    hooks.get( "init" )();
    expect( hooks.has( "diceSoNiceReady" ) ).toBe( false );
    expect( CONFIG.fontDefinitions ).toEqual( {} );
  } );

  it( "makes the font and native customization available without the custom shapes API", async () => {
    modules.set( moduleId, { active: true, version: "6.2.9" } );
    diceSoNice();
    hooks.get( "init" )();
    expect( CONFIG.fontDefinitions["Earthdawn Dice STL"] ).toMatchObject( {
      editor: true,
      fonts:  [ { urls: [ "/foundry/systems/ed4e/fonts/earthdawn-dice-stl.ttf" ] } ]
    } );
    await hooks.get( "diceSoNiceReady" )( dice3d );

    expect( dice3d.addDiceShape ).not.toHaveBeenCalled();
    expect( dice3d.addDicePreset ).toHaveBeenCalledTimes( sizes.length );
    for ( const [ index, size ] of sizes.entries() ) {
      const [ preset ] = dice3d.addDicePreset.mock.calls[ index ];
      const type = `d${size}`;
      const symbol = `${assetPath}/symbols/${type}.png`;
      expect( preset ).toEqual( {
        system: customizableId,
        type,
        labels: [
          ...Array.from( { length: size - 1 }, ( _, index ) => String( index + 1 ) ),
          symbol
        ]
      } );
      expect( existsSync( new URL( `../../assets/dice-so-nice/symbols/${type}.png`, import.meta.url ) ) ).toBe( true );
    }
    expect( existsSync( new URL( "../../fonts/earthdawn-dice-stl.ttf", import.meta.url ) ) ).toBe( true );
  } );

  it( "registers the three colliders and all six movable engraved models", async () => {
    const loadAsync = vi.fn( async () => ( {} ) );
    const registerProcessMaterialCallback = vi.fn();
    const settings = { addSettingColor: vi.fn(), addSettingSelect: vi.fn(), addSettingString: vi.fn() };
    const dependencies = Promise.resolve( [
      { DiceSystem: /** Optional module system used by the test. */ class {
        /** @param {string} id  The ID of the dice system. */
        constructor( id ) {
          Object.assign( this, { id, ...settings, registerProcessMaterialCallback } );
        }
      } },
      { TextureLoader: /** Loader whose requests are observed by the test. */ class {
        loadAsync = loadAsync;
      }, SRGBColorSpace: "srgb" }
    ] );

    await registerDicePresets( dice3d, dependencies );

    expect( dice3d.addSystem.mock.calls.map( ( [ system ] ) => system.id ) ).toEqual( [ customizableId, engravedId ] );
    expect( dice3d.addDiceShape.mock.calls.map( ( [ shape ] ) => shape.name ) ).toEqual(
      [ "earthdawn-dice.d8", "earthdawn-dice.d10", "earthdawn-dice.d12" ]
    );
    expect( dice3d.addDicePreset ).toHaveBeenCalledTimes( 2 * sizes.length );

    for ( const size of sizes ) {
      const type = `d${size}`;
      const shape = [ 8, 10, 12 ].includes( size ) ? `${engravedId}.${type}` : undefined;
      expect( dice3d.addDicePreset ).toHaveBeenCalledWith(
        { system: engravedId, type, modelFile: `${assetPath}/models/${type}.glb` }, shape
      );
      expect( existsSync( new URL( `../../assets/dice-so-nice/models/${type}.glb`, import.meta.url ) ) ).toBe( true );
    }

    const process = registerProcessMaterialCallback.mock.calls[0][0];
    const appearance = { systemSettings: { bodyColor: "#008800", surfacePattern: "marble", engravingColor: "#ffaa00" } };
    const body = { name: "Antique ivory", color: { set: vi.fn() } };
    const ink = { name: "Dark engraved ink", color: { set: vi.fn() } };
    await process( "d6", body, appearance );
    await process( "d6", ink, appearance );

    expect( body.color.set ).toHaveBeenCalledWith( "#008800" );
    expect( body.map ).toMatchObject( { colorSpace: "srgb", flipY: false, needsUpdate: true } );
    expect( loadAsync ).toHaveBeenCalledOnce();
    expect( loadAsync ).toHaveBeenCalledWith( `/foundry/${assetPath}/textures/marble.png` );
    expect( ink.color.set ).toHaveBeenCalledWith( "#ffaa00" );
    expect( ink.map ).toBeUndefined();
  } );
} );
