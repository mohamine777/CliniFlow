// A small inline panorama. Repeated shapes use scoped IDs so multiple panels can coexist.
import { useId } from 'react';

export function Coast() {
  const id = useId();
  const ref = (name: string) => '#' + id + name;
  return (
    <svg
      className="coast"
      viewBox="0 0 600 260"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <g id={id + 'palm'} fill="currentColor">
          <path d="M0 0 Q-11 46 -3 107 H6 Q-7 56 0 0 M0 2 Q-38 -17 -50 26 Q-21 4 0 2 M0 2 Q-6 -44 -52 -26 Q-24 -23 0 2 M0 2 Q-28 -45 11 -58 Q-1 -30 0 2 M0 2 Q13 -48 52 -31 Q21 -23 0 2 M0 2 Q44 -23 55 15 Q31 3 0 2 M0 2 Q37 3 29 42 Q19 16 0 2 M0 2 Q-35 7 -25 44 Q-17 19 0 2" />
        </g>
        <g id={id + 'arch'}>
          <path d="M0 32V10a10 10 0 0 1 20 0v22" fill="#478f91" />
          <path d="M0 32V10Q0 0 10 0Q4 4 4 11V32" fill="#175d69" />
        </g>
        <g id={id + 'home'}>
          <path d="M0 0h49v58H0" fill="#fff9e8" />
          <path d="M49 0l24 9v49H49" fill="#94cfc3" />
          <path d="M-2 -3h53v6H-2" fill="#ffffff" />
          {[8, 21, 34].map((x) => (
            <path
              key={x}
              d={`M${x} 11h6v10h-6z m0 19h6v10h-6z`}
              fill="#54979a"
            />
          ))}
        </g>
      </defs>
      <circle cx="348" cy="108" r="73" fill="#fff8d8" />
      <path
        d="M102 155Q179 134 214 143T324 121Q378 98 433 113T600 72V220H102"
        fill="#a1dcd1"
      />
      <path d="M0 170Q46 169 104 170T290 169L445 159V260H0" fill="#91d8d1" />
      <path
        fill="#69c1bb"
        d="M85 193h239v67H0v-32l98-4 148-10-152-2 80-6 84-9z"
      />
      <path
        d="M80 184h62m31 5h82m-197 24h61m52 9h80m-44-43h33"
        stroke="#e5faf2"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M170 165l18-32v32z M191 145l12 20h-12z" fill="white" />
      <path d="M167 168h39l-6 5h-27z" fill="#42898e" />
      <path
        d="M120 90q10-4 17 5q2-10 14-11M169 66q7-3 12 4q3-8 12-8M229 92q6-2 10 4q3-7 11-7"
        stroke="#287579"
        strokeWidth="2.6"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M213 180Q259 155 295 160T413 111L600 73V260H194Z"
        fill="#60b2a6"
      />
      {[
        [244, 156, 0.46],
        [278, 143, 0.62],
        [321, 135, 0.68],
        [362, 110, 0.72],
        [405, 100, 0.82],
        [465, 82, 0.9],
        [521, 70, 1],
        [560, 47, 1],
      ].map(([x, y, k]) => (
        <use
          key={x}
          href={ref('home')}
          transform={`translate(${x} ${y}) scale(${k})`}
        />
      ))}
      <path
        fill="#258986"
        d="M186 219Q248 177 316 176T455 129L600 116V260H160"
      />
      <use
        href={ref('palm')}
        transform="translate(330 143) scale(.49)"
        color="#287f7c"
      />
      <path fill="#fff6df" d="M366 142H536V260H366z" />
      <path fill="#f1b68a" d="M384 112h120v34H384z" />
      <path d="M398 114a46 46 0 0 1 92 0" fill="#f29c72" />
      <path d="M444 68q28 10 29 46h17a46 46 0 0 0-46-46" fill="#dd7d5c" />
      <path d="M365 130h174v12H365zm20-20h122v9H385" fill="#fffdf1" />
      <path d="M415 260v-90a29 29 0 0 1 58 0v90" fill="#ffe3bf" />
      <path
        d="M438 152h12v10h10v12h-10v10h-12v-10h-10v-12h10z"
        fill="#08736b"
      />
      {[380, 488].map((x) => (
        <use key={x} href={ref('arch')} x={x} y="155" />
      ))}
      <path d="M424 260v-48a20 20 0 0 1 40 0v48" fill="#246a73" />
      <use href={ref('home')} transform="translate(299 182) scale(1.3)" />
      <use
        href={ref('palm')}
        color="#105b60"
        transform="translate(539 93) rotate(7) scale(1.32)"
      />
      <path
        fill="#167973"
        d="M219 260q11-41 55-38q29-42 76-14q55-26 64 52M465 260q-1-67 62-57q5-63 73-52v109"
      />
      <path
        fill="#0d5557"
        d="M493 260q20-40 53-35q20-33 54-37v72M134 260q79-54 128 0"
      />
    </svg>
  );
}
