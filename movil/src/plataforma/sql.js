import iniciar from 'sql.js/dist/sql-wasm-browser.js';
import wasm from 'sql.js/dist/sql-wasm-browser.wasm?url';

export default () => iniciar({ locateFile: () => wasm });
