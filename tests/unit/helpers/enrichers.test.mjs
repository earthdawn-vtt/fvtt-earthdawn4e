import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { EdRoll, EdRollOptions, toMessage } = vi.hoisted( () => {
  const toMessage = vi.fn();
  return {
    EdRoll:        vi.fn( function() { this.toMessage = toMessage; } ),
    EdRollOptions: vi.fn( function( data ) { Object.assign( this, data ); } ),
    toMessage,
  };
} );

vi.mock( "../../../module/dice/ed-roll.mjs", () => ( { default: EdRoll } ) );
vi.mock( "../../../module/data/roll/common.mjs", () => ( { default: EdRollOptions } ) );
vi.mock( "../../../module/helpers/settings.mjs", () => ( { getSetting: () => "fourth" } ) );
vi.mock( "../../../module/i18n/localization.mjs", () => ( { preLocalize: vi.fn() } ) );

import { registerCustomEnrichers } from "../../../module/helpers/enrichers.mjs";
import * as ROLLS from "../../../module/config/rolls.mjs";
import * as STEP_TABLES from "../../../module/dice/step-tables.mjs";

describe( "Journal step rolls", () => {
  let rollAction;
  let enricher;

  beforeEach( () => {
    vi.clearAllMocks();
    vi.stubGlobal( "CONFIG", { TextEditor: { enrichers: [] } } );
    vi.stubGlobal( "_loc", key => key === "ED.Journal.TextEnricher.step" ? "Step" : "Click to roll" );
    vi.stubGlobal( "document", {
      body:          { addEventListener: vi.fn( ( type, listener ) => { rollAction = listener; } ) },
      createElement: vi.fn( tag => ( { tagName: tag, dataset: {}, append: vi.fn() } ) ),
    } );
    registerCustomEnrichers();
    enricher = CONFIG.TextEditor.enrichers[0];
  } );

  afterEach( () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  } );

  it.each( [
    [ "@Roll(/s 10)", 10, "(2d8)", "", "arbitrary" ],
    [ "@Roll(/s 10 )", 10, "(2d8)", "", "arbitrary" ],
    [ "@Roll(/s 1)", 1, "(1d4-2)", "", "arbitrary" ],
    [ "@Roll(/s 25)", 25, "(1d20+2d12)", "", "arbitrary" ],
    [ "@Roll( /s 13)(Damage)", 13, "(1d12+1d10)", "Damage", "arbitrary" ],
    [ "@Roll( /s 13)(Acid Damage)", 13, "(1d12+1d10)", "Acid Damage", "arbitrary" ],
    [ "@Roll(/s 10)(Action)", 10, "(2d8)", "Action", "arbitrary" ],
    [ "@Roll(/s 10)(Effect)", 10, "(2d8)", "Effect", "arbitrary" ],
    [ "@Roll(/s 10)(Damage)(damage)", 10, "(2d8)", "Damage", "effect" ],
    [ "@Roll(/s 10)()(damage)", 10, "(2d8)", "", "effect" ],
    [ "@Roll(/s 10)(Attack!)(action)", 10, "(2d8)", "Attack!", "action" ],
    [ "@Roll(/s 10)(Healing)(effect)", 10, "(2d8)", "Healing", "effect" ],
    [ "@rOlL(/S 10) (Damage: 50%!) (DAMAGE)", 10, "(2d8)", "Damage: 50%!", "effect" ],
  ] )( "rolls %s with a numeric step and preserved options", async ( text, step, formula, flavor, testType ) => {
    const match = text.matchAll( enricher.pattern ).next().value;
    expect( match?.[0] ).toBe( text );
    const link = await enricher.enricher( match, {} );
    expect( link.dataset ).toEqual( { rollCmd: match.groups.rollCmd.trim(), rollFlavor: flavor, testType } );
    expect( link.append.mock.calls[0][1] ).not.toContain( "undefined" );
    expect( ROLLS.testTypes[testType] ).toBeDefined();

    await rollAction( { target: { closest: () => link }, stopPropagation: vi.fn() } );

    expect( EdRollOptions ).toHaveBeenCalledWith( { step: { base: step }, chatFlavor: flavor, testType } );
    expect( EdRoll ).toHaveBeenCalledWith( formula, {}, expect.any( EdRollOptions ) );
    expect( toMessage ).toHaveBeenCalledOnce();
  } );

  it.each( [
    "/s 10 + 3", "/s 10 + 0", "/s10+3",
    "/s 10 + 3 + 4", "/s 10 - 2", "/s 10 * 2", "/s 10 / 2",
    "/s 10 + 1d6", "/s 10.5", "/s 10 + 3.5", "/s 10 + (3 * (2 + 1))",
    "/s 10 + invalid", "/s 0", "/s 9007199254740992",
  ] )( "leaves unsupported command %s as text", async command => {
    const text = `@Roll(${command})(Damage)(damage)`;
    const match = text.matchAll( enricher.pattern ).next().value;
    const link = match ? await enricher.enricher( match, {} ) : null;

    expect( link ).toBeNull();
    expect( EdRoll ).not.toHaveBeenCalled();
  } );

  it.each( [ "/s 10 + 3", "/s 10 + 0", "/s10+3", "/s 10 + 3 + 4", "/s 10 + 1d6", "/s 10.5" ] )(
    "does not partially roll an unsupported link command %s", async rollCmd => {
      const link = { dataset: { rollCmd } };
      await rollAction( { target: { closest: () => link }, stopPropagation: vi.fn() } );

      expect( EdRoll ).not.toHaveBeenCalled();
      expect( toMessage ).not.toHaveBeenCalled();
    }
  );

  it( "converts the step to dice only after clicking the link", async () => {
    const getDice = vi.spyOn( STEP_TABLES, "default" );
    const match = "@Roll(/s 10)".matchAll( enricher.pattern ).next().value;
    const link = await enricher.enricher( match, {} );

    expect( getDice ).not.toHaveBeenCalled();
    await rollAction( { target: { closest: () => link }, stopPropagation: vi.fn() } );
    expect( getDice ).toHaveBeenCalledExactlyOnceWith( 10 );
    expect( toMessage ).toHaveBeenCalledOnce();
  } );

  it( "does not post a roll when the step table rejects it", async () => {
    vi.spyOn( STEP_TABLES, "default" ).mockImplementation( () => { throw new Error( "Unsupported step" ); } );
    const link = { dataset: { rollCmd: "/s 10" } };
    await rollAction( { target: { closest: () => link }, stopPropagation: vi.fn() } );

    expect( EdRoll ).not.toHaveBeenCalled();
    expect( toMessage ).not.toHaveBeenCalled();
  } );
  it( "keeps description markup and quotes as text", async () => {
    const text = "@Roll(/s 10)(<img src=\"x\"> & \"damage\")";
    const match = text.matchAll( enricher.pattern ).next().value;
    const link = await enricher.enricher( match, {} );

    expect( link.dataset.rollFlavor ).toBe( "<img src=\"x\"> & \"damage\"" );
    expect( link.append.mock.calls[0][1] ).toContain( link.dataset.rollFlavor );
    expect( document.createElement.mock.calls.map( ( [ tag ] ) => tag ) ).toEqual( [ "a", "i" ] );
  } );

  it( "ignores clicks outside journal roll links", async () => {
    const event = { target: { closest: () => null }, stopPropagation: vi.fn() };
    await rollAction( event );

    expect( EdRoll ).not.toHaveBeenCalled();
    expect( event.stopPropagation ).not.toHaveBeenCalled();
  } );

  it( "keeps separate roll links and following text separate", () => {
    const text = "First @Roll(/s 10)(Hit)(action), then @Roll(/s 14)(Burn)(damage).";
    const matches = Array.from( text.matchAll( enricher.pattern ) );

    expect( matches.map( match => match[0] ) ).toEqual( [
      "@Roll(/s 10)(Hit)(action)", "@Roll(/s 14)(Burn)(damage)",
    ] );
  } );
} );
