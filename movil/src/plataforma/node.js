// Lo poco de Node que usa el código de datos del PC
export const promisify = (fn) => fn;

const soloEnPc = () => { throw new Error('Esto solo está en la app del PC'); };
export const exec = soloEnPc;
export const execFile = soloEnPc;
export const spawn = soloEnPc;

export default {
    join: (...partes) => partes.join('/'),
    tmpdir: () => '/tmp'
};
