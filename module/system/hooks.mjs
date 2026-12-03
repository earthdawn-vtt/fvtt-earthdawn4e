import chat from "../hooks/chat.mjs";
import diceSoNice from "../hooks/dice-so-nice.mjs";
import i18n from "../hooks/i18n.mjs";
import init from "../hooks/init.mjs";
import ready from "../hooks/ready.mjs";
import setup from "../hooks/setup.mjs";
import sidebar from "../hooks/sidebar.mjs";
import socket from "../hooks/socket.mjs";

/**
 *
 */
export default function registerHooks() {
  init();
  diceSoNice();
  setup();
  ready();
  chat();
  sidebar();
  i18n();
  socket();
}