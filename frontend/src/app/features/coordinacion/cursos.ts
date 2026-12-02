import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Clase, Curso, Usuario } from '../../core/models/models';
import { CursosService } from '../../core/services/cursos.service';
import { UsuariosService } from '../../core/services/usuarios.service';
import { hhmm, hoyIso, mensajeError, minutos, toApiTime } from '../../core/util/format';
import { ConfirmService } from '../../shared/confirm';
import { Modal } from '../../shared/modal';
import { ToastService } from '../../shared/toast';
import { Cargando, Vacio } from '../../shared/ui';

/** Fila editable de la lista de clases nuevas */
interface FilaClase {
  fecha: string;
  horaInicio: string;
  horaFin: string;
  tema: string;
}

/** Datos del generador "repetir cada semana" */
interface Generador {
  dia: number; // 0 = domingo ... 6 = sábado (igual que Date.getDay)
  desde: string;
  semanas: number;
  horaInicio: string;
  horaFin: string;
  tema: string;
}

@Component({
  selector: 'app-cursos',
  imports: [FormsModule, ReactiveFormsModule, Modal, Cargando, Vacio],
  template: `
    <div class="page-head">
      <div>
        <h1>Cursos y matrículas</h1>
        <p class="muted">Cree cursos, asigne docentes y matricule alumnos.</p>
      </div>
      <button type="button" class="btn btn-primary" (click)="nuevo()">+ Nuevo curso</button>
    </div>

    <div class="toolbar">
      <div class="field inline">
        <label for="doc">Docente</label>
        <select id="doc" [ngModel]="docenteFiltro()" (ngModelChange)="setDocente($event)">
          <option [ngValue]="null">Todos</option>
          @for (d of docentes(); track d.id) {
            <option [ngValue]="d.id">{{ d.nombres }} {{ d.apellidos }}</option>
          }
        </select>
      </div>
      <span class="toolbar-count muted">{{ lista().length }} curso(s)</span>
    </div>

    @if (cargando()) {
      <app-cargando />
    } @else if (lista().length === 0) {
      <app-vacio texto="No hay cursos registrados." />
    } @else {
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr><th>Curso</th><th>Sección</th><th>Periodo</th><th>Docente</th><th></th></tr>
          </thead>
          <tbody>
            @for (c of lista(); track c.id) {
              <tr>
                <td><strong>{{ c.nombre }}</strong></td>
                <td>{{ c.seccion }}</td>
                <td>{{ c.periodo }}</td>
                <td>{{ c.docenteNombre }}</td>
                <td class="t-right nowrap">
                  <button type="button" class="btn btn-sm" (click)="abrirMatriculas(c)">Alumnos</button>
                  <button type="button" class="btn btn-sm" (click)="editar(c)">Editar</button>
                  <button type="button" class="btn btn-sm btn-danger-ghost" (click)="eliminar(c)">Eliminar</button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }

    <!-- ===== Formulario de curso ===== -->
    @if (formAbierto()) {
      <app-modal [titulo]="editando() ? 'Editar curso' : 'Nuevo curso'" ancho="lg" (cerrar)="formAbierto.set(false)">
        <form id="form-curso" [formGroup]="form" (ngSubmit)="guardar()" novalidate>
          <div class="field">
            <label for="n">Nombre</label>
            <input id="n" formControlName="nombre" maxlength="150" />
            @if (inv('nombre')) { <small class="err">Obligatorio (máx. 150)</small> }
          </div>
          <div class="row2">
            <div class="field">
              <label for="s">Sección</label>
              <input id="s" formControlName="seccion" maxlength="20" />
              @if (inv('seccion')) { <small class="err">Obligatoria</small> }
            </div>
            <div class="field">
              <label for="p">Periodo</label>
              <input id="p" formControlName="periodo" maxlength="20" placeholder="2026-II" />
              @if (inv('periodo')) { <small class="err">Obligatorio</small> }
            </div>
          </div>
          <div class="field">
            <label for="d">Docente</label>
            <select id="d" formControlName="docenteId">
              <option [ngValue]="null" disabled>Seleccione…</option>
              @for (d of docentes(); track d.id) {
                <option [ngValue]="d.id">{{ d.nombres }} {{ d.apellidos }}</option>
              }
            </select>
            @if (inv('docenteId')) { <small class="err">Seleccione un docente</small> }
          </div>
        </form>

        <!-- Clases del curso (se guardan junto con el curso) -->
        <section class="clases-box" aria-label="Clases del curso">
          <h3>Clases</h3>

          @if (editando()) {
            <div class="bloque">
              <span class="eyebrow">Ya programadas</span>
              @if (cargandoExistentes()) {
                <app-cargando />
              } @else if (existentes().length === 0) {
                <p class="muted">Este curso aún no tiene clases.</p>
              } @else {
                @for (cl of existentes(); track cl.id) {
                  <div class="exist">
                    <span>
                      <strong>{{ fmtFecha(cl.fechaOriginal) }}</strong> · {{ hhmm(cl.horaInicio) }}–{{ hhmm(cl.horaFin) }}
                      @if (cl.tema) { · {{ cl.tema }} }
                    </span>
                    <button type="button" class="btn btn-sm btn-danger-ghost" (click)="quitarExistente(cl)">Quitar</button>
                  </div>
                }
              }
            </div>
          }

          <div class="gen">
            <strong>Repetir cada semana</strong>
            <p class="muted">
              Elija el día y el horario, y se generan todas las clases del periodo de una vez.
              Después puede ajustarlas o quitarlas en la lista de abajo.
            </p>
            <div class="gen-grid">
              <div class="field">
                <label for="g-dia">Día</label>
                <select id="g-dia" [ngModel]="gen().dia" (ngModelChange)="setGen('dia', $event)">
                  @for (d of dias; track d.v) {
                    <option [ngValue]="d.v">{{ d.n }}</option>
                  }
                </select>
              </div>
              <div class="field">
                <label for="g-desde">A partir del</label>
                <input id="g-desde" type="date" [min]="hoy" [ngModel]="gen().desde" (ngModelChange)="setGen('desde', $event)" />
              </div>
              <div class="field">
                <label for="g-sem">Semanas</label>
                <input id="g-sem" type="number" min="1" max="30" [ngModel]="gen().semanas" (ngModelChange)="setGen('semanas', $event)" />
              </div>
              <div class="field">
                <label for="g-ini">Desde</label>
                <input id="g-ini" type="time" [ngModel]="gen().horaInicio" (ngModelChange)="setGen('horaInicio', $event)" />
              </div>
              <div class="field">
                <label for="g-fin">Hasta</label>
                <input id="g-fin" type="time" [ngModel]="gen().horaFin" (ngModelChange)="setGen('horaFin', $event)" />
              </div>
              <div class="field">
                <label for="g-tema">Tema (opcional)</label>
                <input id="g-tema" type="text" maxlength="200" [ngModel]="gen().tema" (ngModelChange)="setGen('tema', $event)" />
              </div>
            </div>
            <div>
              <button type="button" class="btn btn-sm" (click)="generar()">Generar clases</button>
            </div>
          </div>

          <div class="bloque">
            <span class="eyebrow">Clases a programar ({{ filas().length }})</span>
            @if (filas().length === 0) {
              <p class="muted">Aún no agregó clases nuevas. Genérelas arriba o agréguelas una por una.</p>
            }
            @for (f of filas(); track $index; let i = $index) {
              <div class="fila-wrap">
                <div class="fila">
                  <input type="date" [min]="hoy" [ngModel]="f.fecha" (ngModelChange)="setFila(i, 'fecha', $event)"
                         [attr.aria-label]="'Fecha de la clase ' + (i + 1)" />
                  <input type="time" [ngModel]="f.horaInicio" (ngModelChange)="setFila(i, 'horaInicio', $event)"
                         [attr.aria-label]="'Hora de inicio de la clase ' + (i + 1)" />
                  <input type="time" [ngModel]="f.horaFin" (ngModelChange)="setFila(i, 'horaFin', $event)"
                         [attr.aria-label]="'Hora de fin de la clase ' + (i + 1)" />
                  <input class="tema" type="text" maxlength="200" placeholder="Tema (opcional)" [ngModel]="f.tema"
                         (ngModelChange)="setFila(i, 'tema', $event)" [attr.aria-label]="'Tema de la clase ' + (i + 1)" />
                  <button type="button" class="btn btn-sm btn-danger-ghost quitar" (click)="quitarFila(i)">Quitar</button>
                </div>
                @if (filaError(f); as e) {
                  <small class="err">{{ e }}</small>
                }
              </div>
            }
            <div>
              <button type="button" class="btn btn-sm" (click)="agregarFila()">+ Agregar clase</button>
            </div>
          </div>
        </section>

        <ng-container pie>
          <button type="button" class="btn" (click)="formAbierto.set(false)">Cancelar</button>
          <button type="submit" form="form-curso" class="btn btn-primary" [disabled]="guardando()">
            {{ guardando() ? 'Guardando…' : 'Guardar' }}
          </button>
        </ng-container>
      </app-modal>
    }

    <!-- ===== Matrículas ===== -->
    @if (cursoMat(); as c) {
      <app-modal [titulo]="'Alumnos de ' + c.nombre + ' (' + c.seccion + ')'" ancho="lg" (cerrar)="cursoMat.set(null)">
        <div class="matricular">
          <select [ngModel]="alumnoSel()" (ngModelChange)="alumnoSel.set($event)" aria-label="Alumno a matricular">
            <option [ngValue]="null">Seleccione un alumno para matricular…</option>
            @for (a of disponibles(); track a.id) {
              <option [ngValue]="a.id">{{ a.nombres }} {{ a.apellidos }} — {{ a.cui }}</option>
            }
          </select>
          <button type="button" class="btn btn-primary" [disabled]="alumnoSel() === null" (click)="matricular(c)">
            Matricular
          </button>
        </div>

        @if (cargandoMat()) {
          <app-cargando />
        } @else if (matriculados().length === 0) {
          <app-vacio texto="Este curso aún no tiene alumnos matriculados." />
        } @else {
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>CUI</th><th>Alumno</th><th>Correo</th><th></th></tr></thead>
              <tbody>
                @for (a of matriculados(); track a.id) {
                  <tr>
                    <td>{{ a.cui }}</td>
                    <td><strong>{{ a.nombres }} {{ a.apellidos }}</strong></td>
                    <td>{{ a.correo }}</td>
                    <td class="t-right">
                      <button type="button" class="btn btn-sm btn-danger-ghost" (click)="desmatricular(c, a)">Quitar</button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        <ng-container pie>
          <span class="muted grow">{{ matriculados().length }} alumno(s) matriculado(s)</span>
          <button type="button" class="btn" (click)="cursoMat.set(null)">Cerrar</button>
        </ng-container>
      </app-modal>
    }
  `,
  styles: [
    `
      .clases-box { margin-top: 1.25rem; padding-top: 1rem; border-top: 1px solid var(--border);
        display: flex; flex-direction: column; gap: 1rem; }
      .clases-box h3 { margin: 0; font-size: 1rem; }
      .bloque { display: flex; flex-direction: column; gap: .5rem; }
      .gen { display: flex; flex-direction: column; gap: .6rem; padding: .85rem 1rem;
        background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px; }
      .gen p { margin: 0; }
      .gen-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: .6rem; }
      .gen-grid .field { margin: 0; }
      .fila-wrap { display: flex; flex-direction: column; gap: .2rem; }
      .fila { display: grid; grid-template-columns: 1.2fr .9fr .9fr 1.6fr auto; gap: .5rem; align-items: center; }
      .exist { display: flex; align-items: center; justify-content: space-between; gap: .75rem;
        padding: .5rem .75rem; background: var(--surface); border: 1px solid var(--border);
        border-radius: 8px; font-size: .9rem; }
      @media (max-width: 640px) {
        .fila { grid-template-columns: 1fr 1fr; }
        .fila .tema, .fila .quitar { grid-column: 1 / -1; }
      }
    `,
  ],
})
export class Cursos {
  private readonly svc = inject(CursosService);
  private readonly usuarios = inject(UsuariosService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  protected readonly lista = signal<Curso[]>([]);
  protected readonly docentes = signal<Usuario[]>([]);
  protected readonly todosAlumnos = signal<Usuario[]>([]);
  protected readonly cargando = signal(true);
  protected readonly docenteFiltro = signal<number | null>(null);

  // formulario
  protected readonly formAbierto = signal(false);
  protected readonly editando = signal<Curso | null>(null);
  protected readonly guardando = signal(false);
  protected readonly form = this.fb.group({
    nombre: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(150)]),
    seccion: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(20)]),
    periodo: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(20)]),
    docenteId: this.fb.control<number | null>(null, Validators.required),
  });

  // clases que se guardan junto con el curso
  protected readonly hoy = hoyIso();
  protected readonly hhmm = hhmm;
  protected readonly dias = [
    { v: 1, n: 'Lunes' },
    { v: 2, n: 'Martes' },
    { v: 3, n: 'Miércoles' },
    { v: 4, n: 'Jueves' },
    { v: 5, n: 'Viernes' },
    { v: 6, n: 'Sábado' },
    { v: 0, n: 'Domingo' },
  ];
  protected readonly filas = signal<FilaClase[]>([]);
  protected readonly existentes = signal<Clase[]>([]);
  protected readonly cargandoExistentes = signal(false);
  protected readonly intento = signal(false);
  protected readonly gen = signal<Generador>(this.generadorInicial());

  // matrículas
  protected readonly cursoMat = signal<Curso | null>(null);
  protected readonly matriculados = signal<Usuario[]>([]);
  protected readonly cargandoMat = signal(false);
  protected readonly alumnoSel = signal<number | null>(null);
  protected readonly disponibles = computed(() => {
    const ya = new Set(this.matriculados().map((a) => a.id));
    return this.todosAlumnos().filter((a) => a.activo && !ya.has(a.id));
  });

  constructor() {
    this.usuarios.listar('DOCENTE').subscribe({ next: (d) => this.docentes.set(d), error: () => {} });
    this.usuarios.listar('ALUMNO').subscribe({ next: (a) => this.todosAlumnos.set(a), error: () => {} });
    this.cargar();
  }

  protected inv(campo: string): boolean {
    const c = this.form.get(campo);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  protected setDocente(id: number | null) {
    this.docenteFiltro.set(id);
    this.cargar();
  }

  private cargar() {
    this.cargando.set(true);
    this.svc.listar(this.docenteFiltro()).subscribe({
      next: (l) => {
        this.lista.set(l);
        this.cargando.set(false);
      },
      error: (e) => {
        this.cargando.set(false);
        this.toast.error(mensajeError(e));
      },
    });
  }

  // ---------- CRUD ----------
  protected nuevo() {
    this.editando.set(null);
    this.form.reset({ nombre: '', seccion: '', periodo: '', docenteId: null });
    this.reiniciarClases();
    this.formAbierto.set(true);
  }

  protected editar(c: Curso) {
    this.editando.set(c);
    this.form.reset({ nombre: c.nombre, seccion: c.seccion, periodo: c.periodo, docenteId: c.docenteId });
    this.reiniciarClases();
    this.cargarExistentes(c.id);
    this.formAbierto.set(true);
  }

  protected guardar() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.intento.set(true);
    if (this.filas().some((f) => this.filaError(f))) {
      this.toast.error('Revise las clases: hay filas incompletas o con errores');
      return;
    }
    const v = this.form.getRawValue();
    const clases = this.filas().map((f) => ({
      fecha: f.fecha,
      horaInicio: toApiTime(f.horaInicio),
      horaFin: toApiTime(f.horaFin),
      tema: f.tema.trim(),
    }));
    const req = { nombre: v.nombre, seccion: v.seccion, periodo: v.periodo, docenteId: v.docenteId!, clases };
    const edit = this.editando();
    this.guardando.set(true);
    const op = edit ? this.svc.actualizar(edit.id, req) : this.svc.crear(req);
    op.subscribe({
      next: () => {
        this.guardando.set(false);
        this.formAbierto.set(false);
        const extra = clases.length ? ` con ${clases.length} clase(s) nueva(s)` : '';
        this.toast.ok((edit ? 'Curso actualizado' : 'Curso creado') + extra);
        this.cargar();
      },
      error: (e) => {
        this.guardando.set(false);
        this.toast.error(mensajeError(e));
      },
    });
  }

  protected async eliminar(c: Curso) {
    const ok = await this.confirm.preguntar({
      titulo: 'Eliminar curso',
      mensaje: `¿Eliminar "${c.nombre}" (sección ${c.seccion})? Se eliminarán también sus matrículas y clases. Si alguna clase ya tiene solicitudes de reprogramación, no se podrá eliminar.`,
      confirmar: 'Eliminar',
      peligro: true,
    });
    if (!ok) return;
    this.svc.eliminar(c.id).subscribe({
      next: () => {
        this.toast.ok('Curso eliminado');
        this.cargar();
      },
      error: (e) => this.toast.error(mensajeError(e)),
    });
  }

  // ---------- Clases del curso ----------
  private generadorInicial(): Generador {
    return { dia: 1, desde: hoyIso(), semanas: 8, horaInicio: '08:00', horaFin: '10:00', tema: '' };
  }

  private reiniciarClases() {
    this.filas.set([]);
    this.existentes.set([]);
    this.intento.set(false);
    this.gen.set(this.generadorInicial());
  }

  private cargarExistentes(cursoId: number) {
    this.cargandoExistentes.set(true);
    this.svc.clases(cursoId).subscribe({
      next: (l) => {
        this.existentes.set(l);
        this.cargandoExistentes.set(false);
      },
      error: (e) => {
        this.cargandoExistentes.set(false);
        this.toast.error(mensajeError(e));
      },
    });
  }

  protected fmtFecha(iso: string): string {
    return new Date(`${iso}T00:00:00`).toLocaleDateString('es-PE', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  protected setGen<K extends keyof Generador>(campo: K, valor: Generador[K]) {
    this.gen.update((g) => ({ ...g, [campo]: valor }));
  }

  /** Fecha local yyyy-MM-dd (sin desfase por zona horaria) */
  private iso(d: Date): string {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  /** Crea una fila por semana, desde el primer día elegido a partir de la fecha indicada */
  protected generar() {
    const g = this.gen();
    if (!g.desde || !g.horaInicio || !g.horaFin) {
      this.toast.error('Indique el día, la fecha de inicio y el horario');
      return;
    }
    if (minutos(g.horaInicio) >= minutos(g.horaFin)) {
      this.toast.error('La hora de inicio debe ser anterior a la hora de fin');
      return;
    }
    const semanas = Math.min(Math.max(Math.trunc(Number(g.semanas)) || 0, 1), 30);
    const primera = new Date(`${g.desde}T00:00:00`);
    primera.setDate(primera.getDate() + ((g.dia - primera.getDay() + 7) % 7));

    const actuales = this.filas();
    const nuevas: FilaClase[] = [];
    for (let i = 0; i < semanas; i++) {
      const d = new Date(primera);
      d.setDate(primera.getDate() + 7 * i);
      const fila = { fecha: this.iso(d), horaInicio: g.horaInicio, horaFin: g.horaFin, tema: g.tema.trim() };
      const repetida = actuales.some(
        (x) => x.fecha === fila.fecha && x.horaInicio === fila.horaInicio && x.horaFin === fila.horaFin,
      );
      if (!repetida) nuevas.push(fila);
    }
    this.filas.set(
      [...actuales, ...nuevas].sort((a, b) => (a.fecha + a.horaInicio).localeCompare(b.fecha + b.horaInicio)),
    );
    this.toast.ok(`${nuevas.length} clase(s) generada(s)`);
  }

  protected agregarFila() {
    this.filas.update((f) => [...f, { fecha: '', horaInicio: '08:00', horaFin: '10:00', tema: '' }]);
  }

  protected quitarFila(i: number) {
    this.filas.update((f) => f.filter((_, idx) => idx !== i));
  }

  protected setFila<K extends keyof FilaClase>(i: number, campo: K, valor: FilaClase[K]) {
    this.filas.update((f) => f.map((x, idx) => (idx === i ? { ...x, [campo]: valor } : x)));
  }

  /** Mensaje de error de una fila ('' si está bien) */
  protected filaError(f: FilaClase): string {
    if (!f.fecha || !f.horaInicio || !f.horaFin) return this.intento() ? 'Complete la fecha y las horas' : '';
    if (f.fecha < this.hoy) return 'La fecha no puede estar en el pasado';
    if (minutos(f.horaInicio) >= minutos(f.horaFin)) return 'La hora de inicio debe ser anterior a la hora de fin';
    return '';
  }

  protected async quitarExistente(cl: Clase) {
    const curso = this.editando();
    if (!curso) return;
    const ok = await this.confirm.preguntar({
      titulo: 'Quitar clase',
      mensaje: `¿Quitar la clase del ${this.fmtFecha(cl.fechaOriginal)} (${hhmm(cl.horaInicio)}–${hhmm(cl.horaFin)})? Si ya tiene solicitudes de reprogramación no se podrá quitar.`,
      confirmar: 'Quitar',
      peligro: true,
    });
    if (!ok) return;
    this.svc.eliminarClase(curso.id, cl.id).subscribe({
      next: () => {
        this.existentes.update((l) => l.filter((x) => x.id !== cl.id));
        this.toast.ok('Clase eliminada');
      },
      error: (e) => this.toast.error(mensajeError(e)),
    });
  }

  // ---------- Matrículas ----------
  protected abrirMatriculas(c: Curso) {
    this.cursoMat.set(c);
    this.alumnoSel.set(null);
    this.matriculados.set([]);
    this.cargandoMat.set(true);
    this.svc.alumnos(c.id).subscribe({
      next: (l) => {
        this.matriculados.set(l);
        this.cargandoMat.set(false);
      },
      error: (e) => {
        this.cargandoMat.set(false);
        this.toast.error(mensajeError(e));
      },
    });
  }

  protected matricular(c: Curso) {
    const id = this.alumnoSel();
    if (id === null) return;
    this.svc.matricular(c.id, id).subscribe({
      next: () => {
        const a = this.todosAlumnos().find((x) => x.id === id);
        if (a) this.matriculados.update((l) => [...l, a]);
        this.alumnoSel.set(null);
        this.toast.ok('Alumno matriculado');
      },
      error: (e) => this.toast.error(mensajeError(e)),
    });
  }

  protected async desmatricular(c: Curso, a: Usuario) {
    const ok = await this.confirm.preguntar({
      titulo: 'Quitar alumno',
      mensaje: `¿Quitar a ${a.nombres} ${a.apellidos} de ${c.nombre}?`,
      confirmar: 'Quitar',
      peligro: true,
    });
    if (!ok) return;
    this.svc.desmatricular(c.id, a.id).subscribe({
      next: () => {
        this.matriculados.update((l) => l.filter((x) => x.id !== a.id));
        this.toast.ok('Alumno retirado del curso');
      },
      error: (e) => this.toast.error(mensajeError(e)),
    });
  }
}