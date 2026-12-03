/* 과학 상수 40개 / 단위 변환 40개 (fx-570ES 기준 번호) */
(function (FX) {
  'use strict';

  const CONSTANTS = [
    ['mp', 'proton mass', 1.67262158e-27],
    ['mn', 'neutron mass', 1.67492716e-27],
    ['me', 'electron mass', 9.10938188e-31],
    ['mμ', 'muon mass', 1.88353109e-28],
    ['a₀', 'Bohr radius', 0.5291772083e-10],
    ['h', 'Planck constant', 6.62606876e-34],
    ['μN', 'nuclear magneton', 5.05078317e-27],
    ['μB', 'Bohr magneton', 927.400899e-26],
    ['ħ', 'Planck const, rationalized', 1.054571596e-34],
    ['α', 'fine-structure constant', 7.297352533e-3],
    ['re', 'classical electron radius', 2.817940285e-15],
    ['λc', 'Compton wavelength', 2.426310215e-12],
    ['γp', 'proton gyromagnetic ratio', 2.67522212e8],
    ['λcp', 'proton Compton wavelength', 1.321409847e-15],
    ['λcn', 'neutron Compton wavelength', 1.319590898e-15],
    ['R∞', 'Rydberg constant', 10973731.568549],
    ['u', 'atomic mass constant', 1.66053873e-27],
    ['μp', 'proton magnetic moment', 1.410606633e-26],
    ['μe', 'electron magnetic moment', -928.476362e-26],
    ['μn', 'neutron magnetic moment', -0.96623640e-26],
    ['μμ', 'muon magnetic moment', -4.49044813e-26],
    ['F', 'Faraday constant', 96485.3415],
    ['e', 'elementary charge', 1.602176462e-19],
    ['NA', 'Avogadro constant', 6.02214199e23],
    ['k', 'Boltzmann constant', 1.3806503e-23],
    ['Vm', 'molar volume of ideal gas', 22.413996e-3],
    ['R', 'molar gas constant', 8.314472],
    ['C₀', 'speed of light in vacuum', 299792458],
    ['C₁', 'first radiation constant', 3.74177107e-16],
    ['C₂', 'second radiation constant', 1.4387752e-2],
    ['σ', 'Stefan-Boltzmann constant', 5.670400e-8],
    ['ε₀', 'electric constant', 8.854187817e-12],
    ['μ₀', 'magnetic constant', 12.566370614e-7],
    ['φ₀', 'magnetic flux quantum', 2.067833636e-15],
    ['g', 'standard gravity', 9.80665],
    ['G₀', 'conductance quantum', 7.748091696e-5],
    ['Z₀', 'impedance of vacuum', 376.730313461],
    ['t', 'Celsius temperature', 273.15],
    ['G', 'Newtonian gravitation', 6.673e-11],
    ['atm', 'standard atmosphere', 101325],
  ].map(([sym, name, value]) => Object.freeze({ sym, name, value }));

  const lin = (k) => [(x) => x * k, (x) => x / k];

  const PAIRS = [
    ['in', 'cm', ...lin(2.54)],
    ['ft', 'm', ...lin(0.3048)],
    ['yd', 'm', ...lin(0.9144)],
    ['mile', 'km', ...lin(1.609344)],
    ['n mile', 'm', ...lin(1852)],
    ['acre', 'm²', ...lin(4046.856422)],
    ['gal(US)', 'ℓ', ...lin(3.785411784)],
    ['gal(UK)', 'ℓ', ...lin(4.54609)],
    ['pc', 'km', ...lin(3.085678e13)],
    ['km/h', 'm/s', ...lin(1 / 3.6)],
    ['oz', 'g', ...lin(28.34952313)],
    ['lb', 'kg', ...lin(0.45359237)],
    ['atm', 'Pa', ...lin(101325)],
    ['mmHg', 'Pa', ...lin(133.3223684)],
    ['hp', 'kW', ...lin(0.7456998716)],
    ['kgf/cm²', 'Pa', ...lin(98066.5)],
    ['kgf·m', 'J', ...lin(9.80665)],
    ['lbf/in²', 'kPa', ...lin(6.894757293)],
    ['°F', '°C', (x) => (x - 32) / 1.8, (x) => x * 1.8 + 32],
    ['J', 'cal', ...lin(1 / 4.1858)],
  ];

  const CONVERSIONS = [];
  PAIRS.forEach(([a, b, fwd, back]) => {
    CONVERSIONS.push(Object.freeze({ label: `${a}▶${b}`, fn: fwd }));
    CONVERSIONS.push(Object.freeze({ label: `${b}▶${a}`, fn: back }));
  });

  FX.data = Object.freeze({ CONSTANTS, CONVERSIONS });
})(globalThis.FX = globalThis.FX || {});
