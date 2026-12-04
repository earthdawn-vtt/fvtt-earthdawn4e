/**
 * Test Instructions: Open an owned item with a suspended effect and an empty UUID cache.
 * Activate the effect from the item sheet and reopen it to check the saved state.
 * Clear the rendered UUID and suspend the effect by its embedded document ID.
 */

/**
 * Registers the item effect activation test.
 * @param {object} context - The Quench test context.
 * @param {Function} context.describe - Defines a test suite.
 * @param {Function} context.it - Defines a test case.
 * @param {Function} context.expect - Asserts the result.
 */
export default ( { describe, it, expect } ) => {
  describe( "Item effect activation", () => {
    it( "persists activation before the editor opens and resolves effects by embedded ID", async function () {
      this.timeout( 15_000 );

      const actor = await Actor.create( { name: "Item effect test", type: "npc" } );
      let sheet;
      try {
        const [ item ] = await actor.createEmbeddedDocuments( "Item", [ {
          name: "Item effect test",
          type: "equipment",
        } ] );
        const [ effect ] = await item.createEmbeddedDocuments( "ActiveEffect", [
          { name: "Suspended effect", type: "eae", disabled: true },
        ] );
        sheet = item.sheet;
        // Match an existing effect before any sheet has looked up its UUID.
        delete effect._uuid;

        const selector = "input[data-action=\"toggleActiveEffect\"]";
        await sheet.render( { force: true } );
        sheet.changeTab( "effects", "sheet" );
        const checkbox = sheet.element.querySelector( selector );
        expect( checkbox ).to.exist;
        expect( checkbox.checked ).to.be.false;

        const toggle = sheet.options.actions.toggleActiveEffect;
        await toggle.call( sheet, new MouseEvent( "click" ), checkbox );
        expect( effect.toObject().disabled ).to.be.false;

        await sheet.close();
        await sheet.render( { force: true } );
        sheet.changeTab( "effects", "sheet" );
        const reopenedCheckbox = sheet.element.querySelector( selector );
        expect( reopenedCheckbox.checked ).to.be.true;

        reopenedCheckbox.dataset.uuid = "";
        await toggle.call( sheet, new MouseEvent( "click" ), reopenedCheckbox );
        expect( effect.toObject().disabled ).to.be.true;
      } finally {
        await sheet?.close();
        await actor.delete();
      }
    } );
  } );
};
