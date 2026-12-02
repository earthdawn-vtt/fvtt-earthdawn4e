/**
 * Test Instructions: Edit all four text fields of a thread item rank and leave each field.
 * Add an active effect immediately after the edits. Check the stored rank data and reopen
 * the sheet to confirm the edits persist and another rank retains its existing values.
 */

/**
 * Registers the thread item text persistence test.
 * @param {object} context - The Quench test context.
 * @param {Function} context.describe - Defines a test suite.
 * @param {Function} context.it - Defines a test case.
 * @param {Function} context.expect - Asserts the result.
 */
export default ( { describe, it, expect } ) => {
  describe( "Thread item rank text", () => {
    it( "persists edits when a field loses focus before adding an active effect", async function () {
      // The test renders sheets and awaits multiple Foundry document operations.
      this.timeout( 15_000 );

      const firstRank = "system.truePattern.threadItemLevels.1";
      const secondRank = "system.truePattern.threadItemLevels.2";
      const edits = {
        [ `${ firstRank }.keyKnowledge.question` ]: "Key knowledge question",
        [ `${ firstRank }.keyKnowledge.answer` ]:   "Key knowledge answer",
        [ `${ firstRank }.deed` ]:                  "Deed",
        [ `${ firstRank }.effect` ]:                "<strong>Effect description</strong>",
      };
      const item = await Item.create( {
        name:   "Thread item test",
        type:   "equipment",
        system: {
          truePattern: {
            threadItemLevels: {
              1: { level: 1 },
              2: { level: 2, deed: "Existing deed" },
            },
          },
        },
      } );
      const sheet = item.sheet;

      try {
        sheet._sheetMode = sheet.constructor.SHEET_MODES.EDIT;
        await sheet.render( { force: true } );
        sheet.changeTab( "true-pattern", "sheet" );
        sheet.changeTab( "level-1", "truePattern" );

        for ( const [ path, value ] of Object.entries( edits ) ) {
          const field = sheet.element.querySelector( `[data-edit="${ path }"]` );
          expect( field ).to.exist;
          field.focus();
          expect( document.activeElement ).to.equal( field );
          field.innerHTML = value;
          field.blur();
        }

        sheet.changeTab( "effects", "sheet" );
        const createEffect = sheet.element.querySelector( "[data-action=\"createChild\"][data-type=\"effect\"]" );
        expect( createEffect ).to.exist;
        await sheet.options.actions.createChild.call( sheet, new MouseEvent( "click" ), createEffect );
        expect( item.effects.size ).to.equal( 1 );

        const stored = item.toObject();
        for ( const [ path, value ] of Object.entries( edits ) ) {
          expect( foundry.utils.getProperty( stored, path ), path ).to.equal( value );
        }
        expect( foundry.utils.getProperty( stored, `${ secondRank }.deed` ) ).to.equal( "Existing deed" );

        await sheet.close();
        await sheet.render( { force: true } );
        sheet.changeTab( "true-pattern", "sheet" );
        sheet.changeTab( "level-1", "truePattern" );
        for ( const [ path, value ] of Object.entries( edits ) ) {
          const field = sheet.element.querySelector( `[data-edit="${ path }"]` );
          expect( field?.innerHTML.trim(), path ).to.equal( value );
        }
      } finally {
        for ( const effect of item.effects ) await effect.sheet?.close();
        await sheet.close();
        await item.delete();
      }
    } );
  } );
};
