import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Clase } from '../../core/models/models';
import { ClasesService } from '../../core/services/clases.service';
import { hoyIso, mensajeError } from '../../core/util/format';
import { HoraPipe } from '../../shared/pipes';
import { ToastService } from '../../shared/toast';
import { Cargando, Vacio } from '../../shared/ui';

/** Las clases de un mismo curso, agrupadas en una sola tarjeta */
interface GrupoCurso {
  id: number;
  curso: string;
  seccion: string;
  siguiente: Clase | null; // la próxima clase (hoy o después)
  restantes: Clase[]; // las demás clases próximas
  pasadas: Clase[]; // clases con fecha pasada, la más reciente primero
}

@Component({
  selector: 'app-mis-clases',
  imports: [DatePipe, RouterLink, HoraPipe, Cargando, Vacio],
  template: `
    <div class="page-head">
      <div>
        <h1>Mis clases</h1>
        <p class="muted">Seleccione la clase que desea reprogramar.</p>
      </div>
      @if (hayPasadas()) {
        <label class="check">
          <input type="checkbox" [checked]="verPasadas()" (change)="alternarPasadas()" />
          Mostrar clases pasadas
        </label>
      }
    </div>

    @if (cargando()) {
      <app-cargando />
    } @else if (grupos().length === 0) {
      <app-vacio texto="No tiene clases programadas en sus cursos." />
    } @else {
      <div class="cards">
        @for (g of grupos(); track g.id) {
          <article class="card clase">
            <div class="clase-top">
              <span class="badge badge-info">Sección {{ g.seccion }}</span>
              @if (g.siguiente) {
                <span class="badge badge-neutral">{{ g.restantes.length + 1 }} próxima(s)</span>
              }
            </div>
            <h3>{{ g.curso }}</h3>

            @if (g.siguiente; as c) {
              <span class="eyebrow">Próxima clase</span>
              @if (c.tema) { <p class="muted">{{ c.tema }}</p> }
              <div class="clase-fecha">
                <strong>{{ c.fechaOriginal | date: "EEEE d 'de' MMMM" }}</strong>
                <span>{{ c.horaInicio | hora }} – {{ c.horaFin | hora }}</span>
              </div>
              <a class="btn btn-primary btn-block" [routerLink]="['/docente/clases', c.id, 'proponer']">
                Reprogramar clase
              </a>
            } @else {
              <p class="muted">No tiene clases próximas en este curso.</p>
            }

            @if (g.restantes.length > 0 || (verPasadas() && g.pasadas.length > 0)) {
              <button type="button" class="link-btn" [attr.aria-expanded]="abierto(g.id)" (click)="alternar(g.id)">
                {{ textoVer(g) }}
              </button>
              @if (abierto(g.id)) {
                <ul class="lista">
                  @for (c of g.restantes; track c.id) {
                    <li>
                      <span class="info">
                        <strong>{{ c.fechaOriginal | date: 'EEE d MMM' }} · {{ c.horaInicio | hora }} – {{ c.horaFin | hora }}</strong>
                        @if (c.tema) { <small class="muted">{{ c.tema }}</small> }
                      </span>
                      <a class="btn btn-sm" [routerLink]="['/docente/clases', c.id, 'proponer']">Reprogramar</a>
                    </li>
                  }
                  @if (verPasadas()) {
                    @for (c of g.pasadas; track c.id) {
                      <li class="pasada">
                        <span class="info">
                          <strong>{{ c.fechaOriginal | date: 'EEE d MMM' }} · {{ c.horaInicio | hora }} – {{ c.horaFin | hora }}</strong>
                          <small class="muted">Fecha pasada@if (c.tema) { · {{ c.tema }} }</small>
                        </span>
                        <a class="btn btn-sm" [routerLink]="['/docente/clases', c.id, 'proponer']">Reprogramar</a>
                      </li>
                    }
                  }
                </ul>
              }
            }
          </article>
        }
      </div>
    }
  `,
  styles: [
    `
      .check { display: flex; align-items: center; gap: .45rem; font-size: .9rem; cursor: pointer; }
      .link-btn { background: none; border: 0; padding: .35rem 0 0; color: var(--primary); font: inherit;
        font-weight: 600; text-align: left; cursor: pointer; }
      .link-btn:hover { text-decoration: underline; }
      .lista { list-style: none; margin: .5rem 0 0; padding: 0; display: flex; flex-direction: column;
        gap: .35rem; max-height: 260px; overflow-y: auto; }
      .lista li { display: flex; align-items: center; justify-content: space-between; gap: .6rem;
        padding: .45rem .6rem; background: var(--surface-2); border: 1px solid var(--border);
        border-radius: 8px; font-size: .88rem; }
      .lista li.pasada { opacity: .75; }
      .lista .info { display: flex; flex-direction: column; min-width: 0; }
    `,
  ],
})
export class MisClases {
  private readonly svc = inject(ClasesService);
  private readonly toast = inject(ToastService);

  protected readonly hoy = hoyIso();
  protected readonly cargando = signal(true);
  protected readonly verPasadas = signal(false);
  private readonly abiertos = signal<ReadonlySet<number>>(new Set());
  private readonly _clases = signal<Clase[]>([]);

  /** Una tarjeta por curso; primero los cursos con la clase más cercana */
  protected readonly grupos = computed<GrupoCurso[]>(() => {
    const porCurso = new Map<number, Clase[]>();
    for (const c of this._clases()) {
      const lista = porCurso.get(c.cursoId);
      if (lista) lista.push(c);
      else porCurso.set(c.cursoId, [c]);
    }
    const orden = (a: Clase, b: Clase) =>
      (a.fechaOriginal + a.horaInicio).localeCompare(b.fechaOriginal + b.horaInicio);

    return [...porCurso.entries()]
      .map(([id, lista]) => {
        const proximas = lista.filter((c) => c.fechaOriginal >= this.hoy).sort(orden);
        const pasadas = lista.filter((c) => c.fechaOriginal < this.hoy).sort(orden).reverse();
        return {
          id,
          curso: lista[0].curso,
          seccion: lista[0].seccion,
          siguiente: proximas[0] ?? null,
          restantes: proximas.slice(1),
          pasadas,
        };
      })
      .sort((a, b) =>
        (a.siguiente?.fechaOriginal ?? '9999-12-31').localeCompare(b.siguiente?.fechaOriginal ?? '9999-12-31'),
      );
  });

  protected readonly hayPasadas = computed(() => this.grupos().some((g) => g.pasadas.length > 0));

  constructor() {
    this.svc.mias().subscribe({
      next: (l) => {
        this._clases.set(l);
        this.cargando.set(false);
      },
      error: (e) => {
        this.cargando.set(false);
        this.toast.error(mensajeError(e));
      },
    });
  }

  protected abierto(id: number): boolean {
    return this.abiertos().has(id);
  }

  protected alternar(id: number) {
    this.abiertos.update((s) => {
      const nuevo = new Set(s);
      if (!nuevo.delete(id)) nuevo.add(id);
      return nuevo;
    });
  }

  protected alternarPasadas() {
    this.verPasadas.update((v) => !v);
  }

  protected textoVer(g: GrupoCurso): string {
    if (this.abierto(g.id)) return 'Ocultar clases';
    const total = g.restantes.length + (this.verPasadas() ? g.pasadas.length : 0);
    return total === 1 ? 'Ver 1 clase más' : `Ver las ${total} clases restantes`;
  }
}