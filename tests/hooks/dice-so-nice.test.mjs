/* Test Instructions
 * Simulate the Dice So Nice API. Verify the three strengths, the normal map fallback,
 * and that each adjustable preset retains all six standard dice with Earthdawn symbols.
 */
import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import diceSoNice, { registerDicePresets } from "../../module/hooks/dice-so-nice.mjs";

const moduleId = "dice-so-nice";
const customizableId = "earthdawn-dice-customizable";
const sizes = [ 4, 6, 8, 10, 12, 20 ];

/** Dice So Nice system stub that records the material callback. */
class DiceSystem {
  /** @param {string} id  The system ID. */
  constructor( id ) {
    this.id = id;
    this.registerProcessMaterialCallback = vi.fn();
  }
}

describe( "Earthdawn dice carving depths", () => {
  let modules; let dice3d; let hooks;

  beforeEach( () => {
    modules = new Map();
    hooks = new Map();
    dice3d = { addSystem: vi.fn(), addDicePreset: vi.fn() };
    vi.stubGlobal( "game", {
      modules,
      i18n: { format: ( _, { depth } ) => `Depth ${depth}` }
    } );
    vi.stubGlobal( "Hooks", { once: ( name, callback ) => hooks.set( name, callback ) } );
    vi.stubGlobal( "CONFIG", { fontDefinitions: {} } );
  } );

  afterEach( () => {
    // cspell:words unstub
    vi.unstubAllGlobals();
  } );

  it( "registers the three depths even when the standalone add-on is active", async () => {
    modules.set( moduleId, { active: true } );
    modules.set( "earthdawn-dice", { active: true } );
    const api = "data:text/javascript,export class DiceSystem { constructor(id, name) { this.id = id; this.name = name; } registerProcessMaterialCallback() {} }";
    vi.stubGlobal( "foundry", {
      utils: { getRoute: path => path.endsWith( "/api.js" ) ? api : `/${path}` }
    } );

    diceSoNice();
    hooks.get( "init" )();
    await hooks.get( "diceSoNiceReady" )( dice3d );

    expect( dice3d.addSystem.mock.calls.map( ( [ system ] ) => system.name ) ).toEqual(
      [ "Depth 1", "Depth 2", "Depth 3" ]
    );
    expect( dice3d.addSystem.mock.calls.map( ( [ system ] ) => system.id ) ).not.toContain( customizableId );
    expect( CONFIG.fontDefinitions["Earthdawn Dice Font"].fonts[0].urls ).toEqual(
      [ "/systems/ed4e/fonts/earthdawn-dice-font.ttf" ]
    );
  } );


  it( "clears a stale 6.4.5 bloom flag after the compositor leaves the render pass", async () => {
    modules.set( moduleId, { active: true, version: "6.4.5" } );
    const api = "data:text/javascript,export class DiceSystem { constructor(id) { this.id = id; } registerProcessMaterialCallback() {} }";
    vi.stubGlobal( "foundry", {
      utils: { getRoute: path => path.endsWith( "/api.js" ) ? api : `/${path}` }
    } );
    const globalBloom = { value: 0 };
    dice3d.uniforms = { globalBloom };

    diceSoNice();
    hooks.get( "init" )();
    await hooks.get( "diceSoNiceReady" )( dice3d );

    globalBloom.value = 1;
    expect( globalBloom.value ).toBe( 1 );
    await Promise.resolve();
    expect( globalBloom.value ).toBe( 0 );
  } );

  it( "does not register dice options when Dice So Nice is disabled", () => {
    diceSoNice();
    hooks.get( "init" )();
    expect( hooks.has( "diceSoNiceReady" ) ).toBe( false );
    expect( CONFIG.fontDefinitions ).toEqual( {} );
  } );

  it( "skips registration when the DiceSystem API is unavailable", async () => {
    modules.set( moduleId, { active: true } );
    vi.stubGlobal( "foundry", {
      utils: { getRoute: path => path.endsWith( "/api.js" ) ? "data:text/javascript,export {}" : `/${path}` }
    } );

    diceSoNice();
    hooks.get( "init" )();
    await hooks.get( "diceSoNiceReady" )( dice3d );

    expect( dice3d.addSystem ).not.toHaveBeenCalled();
    expect( dice3d.addDicePreset ).not.toHaveBeenCalled();
    expect( existsSync( new URL( "../../fonts/earthdawn-dice-font.ttf", import.meta.url ) ) ).toBe( true );
  } );

  it( "registers three increasing depths with the same dice and gold coin", () => {
    registerDicePresets( dice3d, { DiceSystem } );
    const systems = dice3d.addSystem.mock.calls.map( ( [ system ] ) => system );
    expect( systems.map( system => system.id ) ).toEqual( [
      `${customizableId}-depth-1`, `${customizableId}-depth-3`, `${customizableId}-depth-5`
    ] );
    expect( dice3d.addDicePreset ).toHaveBeenCalledTimes( 3 * ( sizes.length + 1 ) );

    const strengths = [];
    const labelScales = { 4: 1, 6: 1.4, 12: 1.28 };
    for ( const system of systems ) {
      expect( dice3d.addDicePreset ).toHaveBeenCalledWith( {
        system:    system.id,
        type:      "dc",
        modelFile: "systems/ed4e/assets/dice-so-nice/gold-coin.glb"
      } );
      const [ [ processMaterial ] ] = system.registerProcessMaterialCallback.mock.calls;
      const normalScale = { multiplyScalar: vi.fn() };
      processMaterial( "d20", { normalMap: {}, normalScale, userData: {} } );
      const [ [ strength ] ] = normalScale.multiplyScalar.mock.calls;
      strengths.push( strength );

      const layered = { normalMap: {}, normalScale, userData: { detailNormalMap: {} } };
      processMaterial( "d20", layered );
      expect( layered.userData.detailNormalScale ).toBe( strength );
      expect( normalScale.multiplyScalar ).toHaveBeenCalledOnce();
      expect( () => processMaterial( "d20", {} ) ).not.toThrow();

      for ( const size of sizes ) {
        const type = `d${size}`;
        const symbol = `systems/ed4e/assets/dice-so-nice/symbols/${type}.png`;
        expect( dice3d.addDicePreset ).toHaveBeenCalledWith( {
          system: system.id,
          type,
          labels: [ ...Array.from( { length: size - 1 }, ( _, index ) => String( index + 1 ) ), symbol ],
          ...( labelScales[size] ? { labelScale: labelScales[size] } : {} )
        } );
        expect( existsSync( new URL( `../../assets/dice-so-nice/symbols/${type}.png`, import.meta.url ) ) ).toBe( true );
      }
    }
    expect( strengths ).toEqual( [ 0.25, 1.65, 4.25 ] );
  } );
} );
