import { uid } from './partido.js';

const plantilla = (lista) => lista.map(([dorsal, nombre, apellidos, rol]) => ({ dorsal, nombre, apellidos, rol }));

export const equiposDeEjemplo = () => [
  {
    id: uid(), nombre: 'CV Mediterráneo', color: '#f4f1ea', entrenador: '',
    jugadores: plantilla([
      [1, 'Lucas', 'Navarro', 'Colocador'], [4, 'Mateo', 'Serrano', 'Receptor'], [6, 'Hugo', 'Molina', 'Central'],
      [8, 'Adrián', 'Delgado', 'Opuesto'], [10, 'Pablo', 'Vidal', 'Receptor'], [12, 'Sergio', 'Castro', 'Central'],
      [14, 'Daniel', 'Ortiz', 'Líbero'], [2, 'Iván', 'Lozano', 'Colocador'], [7, 'Marcos', 'Prieto', 'Receptor'], [9, 'Joel', 'Ferrer', 'Opuesto']
    ])
  },
  {
    id: uid(), nombre: 'CV Atlántico', color: '#ffc933', entrenador: '',
    jugadores: plantilla([
      [3, 'Bruno', 'Rey', 'Colocador'], [5, 'Aitor', 'Lago', 'Receptor'], [11, 'Nicolás', 'Souto', 'Central'],
      [13, 'Óscar', 'Vega', 'Opuesto'], [15, 'Martín', 'Cea', 'Receptor'], [17, 'Xoel', 'Pazos', 'Central'],
      [20, 'Rubén', 'Díaz', 'Líbero'], [16, 'Leo', 'Rial', 'Colocador'], [18, 'Álex', 'Seoane', 'Receptor'], [19, 'Gael', 'Outón', 'Opuesto']
    ])
  }
];
