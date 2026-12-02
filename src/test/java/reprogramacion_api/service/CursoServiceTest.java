package reprogramacion_api.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import reprogramacion_api.dto.request.CursoRequest;
import reprogramacion_api.dto.response.CursoResponse;
import reprogramacion_api.dto.response.UsuarioResponse;
import reprogramacion_api.exception.RecursoNoEncontradoException;
import reprogramacion_api.exception.ReglaNegocioException;
import reprogramacion_api.model.Curso;
import reprogramacion_api.model.Matricula;
import reprogramacion_api.model.Usuario;
import reprogramacion_api.model.enums.Rol;
import reprogramacion_api.repository.CursoRepository;
import reprogramacion_api.repository.MatriculaRepository;
import reprogramacion_api.repository.UsuarioRepository;
import reprogramacion_api.support.Datos;
import reprogramacion_api.dto.request.ClaseRequest;
import reprogramacion_api.dto.response.ClaseResponse;
import reprogramacion_api.model.Clase;
import reprogramacion_api.repository.ClaseRepository;
import java.time.LocalDate;
import java.time.LocalTime;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.times;


@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class CursoServiceTest {

    @Mock
    private CursoRepository cursoRepo;
    @Mock
    private UsuarioRepository usuarioRepo;
    @Mock
    private MatriculaRepository matriculaRepo;
    @Mock
    private ClaseRepository claseRepo;
    @InjectMocks
    private CursoService service;

    private Usuario docente;
    private Usuario alumno;
    private Curso curso;

    @BeforeEach
    void setUp() {
        docente = Datos.usuario(2L, Rol.DOCENTE, "docente@utp.edu.pe");
        alumno = Datos.usuario(3L, Rol.ALUMNO, "alumno@utp.edu.pe");
        curso = Datos.curso(10L, docente);
    }

    private CursoRequest req() {
   return new CursoRequest("Base de Datos", "B", "2026-II", 2L, null);
    }

    private CursoRequest reqConClases(ClaseRequest... clases) {
        return new CursoRequest("Base de Datos", "B", "2026-II", 2L, List.of(clases));
    }

    private ClaseRequest claseReq(LocalDate fecha, int desde, int hasta) {
        return new ClaseRequest(fecha, LocalTime.of(desde, 0), LocalTime.of(hasta, 0), "Tema");
    }

    // ---------- CRUD ----------

    @Test
    void listar_sinDocente_devuelveTodosLosCursos() {
        when(cursoRepo.findAll()).thenReturn(List.of(curso));

        List<CursoResponse> res = service.listar(null);

        assertEquals(1, res.size());
        assertEquals("Nombre2 Apellido2", res.get(0).docenteNombre());
        verify(cursoRepo, never()).findByDocenteId(any());
    }

    @Test
    void listar_conDocente_filtraPorDocente() {
        when(cursoRepo.findByDocenteId(2L)).thenReturn(List.of(curso));

        List<CursoResponse> res = service.listar(2L);

        assertEquals(1, res.size());
        assertEquals(2L, res.get(0).docenteId().longValue());
        verify(cursoRepo, never()).findAll();
    }

    @Test
    void obtener_existente_devuelveResponse() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.of(curso));

        CursoResponse res = service.obtener(10L);

        assertEquals("Desarrollo Web", res.nombre());
        assertEquals("A", res.seccion());
        assertEquals("2026-II", res.periodo());
    }

    @Test
    void obtener_inexistente_lanzaNoEncontrado() {
        when(cursoRepo.findById(99L)).thenReturn(Optional.empty());

        assertThrows(RecursoNoEncontradoException.class, () -> service.obtener(99L));
    }

    @Test
    void crear_ok_guardaConElDocenteIndicado() {
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(docente));
        when(cursoRepo.save(any(Curso.class))).thenAnswer(inv -> inv.getArgument(0));

        CursoResponse res = service.crear(req());

        ArgumentCaptor<Curso> cap = ArgumentCaptor.forClass(Curso.class);
        verify(cursoRepo).save(cap.capture());
        assertEquals("Base de Datos", cap.getValue().getNombre());
        assertSame(docente, cap.getValue().getDocente());
        assertEquals("B", res.seccion());
    }

    @Test
    void crear_docenteInexistente_lanzaNoEncontrado() {
        when(usuarioRepo.findById(2L)).thenReturn(Optional.empty());

        assertThrows(RecursoNoEncontradoException.class, () -> service.crear(req()));
        verify(cursoRepo, never()).save(any());
    }

    @Test
    void crear_usuarioSinRolDocente_lanzaReglaNegocio() {
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(alumno));

        assertThrows(ReglaNegocioException.class, () -> service.crear(req()));
        verify(cursoRepo, never()).save(any());
    }

    @Test
    void actualizar_ok_modificaLosCampos() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.of(curso));
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(docente));
        when(cursoRepo.save(any(Curso.class))).thenAnswer(inv -> inv.getArgument(0));

        CursoResponse res = service.actualizar(10L, req());

        assertEquals("Base de Datos", curso.getNombre());
        assertEquals("B", curso.getSeccion());
        assertEquals("Base de Datos", res.nombre());
    }

    @Test
    void actualizar_cursoInexistente_lanzaNoEncontrado() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.empty());

        assertThrows(RecursoNoEncontradoException.class, () -> service.actualizar(10L, req()));
    }

    @Test
    void eliminar_ok_borraMatriculasPrimeroYLuegoElCurso() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.of(curso));

        service.eliminar(10L);

        InOrder orden = inOrder(matriculaRepo, claseRepo, cursoRepo);
        orden.verify(matriculaRepo).deleteByCursoId(10L);
        orden.verify(claseRepo).deleteByCursoId(10L);
        orden.verify(cursoRepo).delete(curso);
    }

    @Test
    void eliminar_inexistente_lanzaNoEncontrado() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.empty());

        assertThrows(RecursoNoEncontradoException.class, () -> service.eliminar(10L));
        verify(matriculaRepo, never()).deleteByCursoId(any());
    }

        // ---------- Curso + clases en un solo paso ----------

    @Test
    void crear_conClases_guardaElCursoYSusClases() {
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(docente));
        when(cursoRepo.save(any(Curso.class))).thenAnswer(inv -> inv.getArgument(0));

        service.crear(reqConClases(
                claseReq(Datos.futuro(), 8, 10),
                new ClaseRequest(Datos.futuro().plusDays(7), LocalTime.of(8, 0), LocalTime.of(10, 0), "  ")));

        ArgumentCaptor<Clase> cap = ArgumentCaptor.forClass(Clase.class);
        verify(claseRepo, times(2)).save(cap.capture());
        List<Clase> guardadas = cap.getAllValues();
        assertEquals(Datos.futuro(), guardadas.get(0).getFechaOriginal());
        assertEquals(LocalTime.of(8, 0), guardadas.get(0).getHoraInicio());
        assertEquals("Tema", guardadas.get(0).getTema());
        assertNull(guardadas.get(1).getTema());   // un tema en blanco se guarda como vacío
        assertEquals("Base de Datos", guardadas.get(0).getCurso().getNombre());
    }

    @Test
    void crear_sinClasesONula_noGuardaClases() {
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(docente));
        when(cursoRepo.save(any(Curso.class))).thenAnswer(inv -> inv.getArgument(0));

        service.crear(req());
        service.crear(new CursoRequest("Base de Datos", "B", "2026-II", 2L, List.of()));

        verify(claseRepo, never()).save(any());
    }

    @Test
    void crear_claseConHoraInicioPosteriorAFin_lanzaYNoGuardaNada() {
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(docente));

        assertThrows(ReglaNegocioException.class,
                () -> service.crear(reqConClases(claseReq(Datos.futuro(), 10, 8))));
        verify(cursoRepo, never()).save(any());
        verify(claseRepo, never()).save(any());
    }

    @Test
    void crear_claseEnElPasado_lanzaYNoGuardaNada() {
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(docente));

        assertThrows(ReglaNegocioException.class,
                () -> service.crear(reqConClases(claseReq(Datos.pasado(), 8, 10))));
        verify(cursoRepo, never()).save(any());
    }

    @Test
    void crear_clasesQueSeCruzanEntreSi_lanzaYNoGuardaNada() {
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(docente));

        assertThrows(ReglaNegocioException.class, () -> service.crear(reqConClases(
                claseReq(Datos.futuro(), 8, 10), claseReq(Datos.futuro(), 9, 11))));
        verify(cursoRepo, never()).save(any());
    }

    @Test
    void crear_clasesConsecutivasSinCruce_sonValidas() {
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(docente));
        when(cursoRepo.save(any(Curso.class))).thenAnswer(inv -> inv.getArgument(0));

        service.crear(reqConClases(claseReq(Datos.futuro(), 8, 10), claseReq(Datos.futuro(), 10, 12)));

        verify(claseRepo, times(2)).save(any(Clase.class));
    }

    @Test
    void actualizar_agregaClasesNuevasSinTocarLasExistentes() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.of(curso));
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(docente));
        when(cursoRepo.save(any(Curso.class))).thenAnswer(inv -> inv.getArgument(0));
        when(claseRepo.findByCursoId(10L)).thenReturn(List.of(Datos.clase(5L, curso)));

        service.actualizar(10L, reqConClases(claseReq(Datos.futuro(), 14, 16)));

        verify(claseRepo).save(any(Clase.class));
        verify(claseRepo, never()).delete(any());
    }

    @Test
    void actualizar_claseQueSeCruzaConUnaExistente_lanzaYNoGuarda() {
        Clase existente = Datos.clase(5L, curso);   // hoy + 3 días, 08:00 a 10:00
        when(cursoRepo.findById(10L)).thenReturn(Optional.of(curso));
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(docente));
        when(claseRepo.findByCursoId(10L)).thenReturn(List.of(existente));

        assertThrows(ReglaNegocioException.class, () -> service.actualizar(10L,
                reqConClases(claseReq(existente.getFechaOriginal(), 9, 11))));
        verify(cursoRepo, never()).save(any());
        verify(claseRepo, never()).save(any());
    }

    @Test
    void listarClases_devuelveLasClasesOrdenadasPorFechaYHora() {
        Clase tarde = Datos.clase(1L, curso);
        Clase temprano = Datos.clase(2L, curso);
        temprano.setFechaOriginal(tarde.getFechaOriginal().minusDays(1));
        when(cursoRepo.findById(10L)).thenReturn(Optional.of(curso));
        when(claseRepo.findByCursoId(10L)).thenReturn(List.of(tarde, temprano));

        List<ClaseResponse> res = service.listarClases(10L);

        assertEquals(2, res.size());
        assertEquals(2L, res.get(0).id().longValue());
        assertEquals(1L, res.get(1).id().longValue());
    }

    @Test
    void listarClases_cursoInexistente_lanzaNoEncontrado() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.empty());

        assertThrows(RecursoNoEncontradoException.class, () -> service.listarClases(10L));
    }

    @Test
    void eliminarClase_ok_borraLaClaseYHaceFlush() {
        Clase clase = Datos.clase(5L, curso);
        when(claseRepo.findById(5L)).thenReturn(Optional.of(clase));

        service.eliminarClase(10L, 5L);

        InOrder orden = inOrder(claseRepo);
        orden.verify(claseRepo).delete(clase);
        orden.verify(claseRepo).flush();
    }

    @Test
    void eliminarClase_deOtroCurso_lanzaNoEncontrado() {
        when(claseRepo.findById(5L)).thenReturn(Optional.of(Datos.clase(5L, curso)));

        assertThrows(RecursoNoEncontradoException.class, () -> service.eliminarClase(99L, 5L));
        verify(claseRepo, never()).delete(any());
    }

    @Test
    void eliminarClase_inexistente_lanzaNoEncontrado() {
        when(claseRepo.findById(5L)).thenReturn(Optional.empty());

        assertThrows(RecursoNoEncontradoException.class, () -> service.eliminarClase(10L, 5L));
    }

    // ---------- Matrículas ----------

    @Test
    void listarAlumnos_ok_devuelveLosAlumnosMatriculados() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.of(curso));
        when(matriculaRepo.findByCursoId(10L)).thenReturn(List.of(Datos.matricula(alumno, curso)));

        List<UsuarioResponse> res = service.listarAlumnos(10L);

        assertEquals(1, res.size());
        assertEquals("alumno@utp.edu.pe", res.get(0).correo());
    }

    @Test
    void listarAlumnos_cursoInexistente_lanzaNoEncontrado() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.empty());

        assertThrows(RecursoNoEncontradoException.class, () -> service.listarAlumnos(10L));
    }

    @Test
    void matricular_ok_guardaLaMatricula() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.of(curso));
        when(usuarioRepo.findById(3L)).thenReturn(Optional.of(alumno));
        when(matriculaRepo.existsByAlumnoIdAndCursoId(3L, 10L)).thenReturn(false);

        service.matricular(10L, 3L);

        ArgumentCaptor<Matricula> cap = ArgumentCaptor.forClass(Matricula.class);
        verify(matriculaRepo).save(cap.capture());
        assertSame(alumno, cap.getValue().getAlumno());
        assertSame(curso, cap.getValue().getCurso());
    }

    @Test
    void matricular_cursoInexistente_lanzaNoEncontrado() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.empty());

        assertThrows(RecursoNoEncontradoException.class, () -> service.matricular(10L, 3L));
    }

    @Test
    void matricular_alumnoInexistente_lanzaNoEncontrado() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.of(curso));
        when(usuarioRepo.findById(3L)).thenReturn(Optional.empty());

        assertThrows(RecursoNoEncontradoException.class, () -> service.matricular(10L, 3L));
    }

    @Test
    void matricular_usuarioSinRolAlumno_lanzaReglaNegocio() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.of(curso));
        when(usuarioRepo.findById(2L)).thenReturn(Optional.of(docente));

        assertThrows(ReglaNegocioException.class, () -> service.matricular(10L, 2L));
        verify(matriculaRepo, never()).save(any());
    }

    @Test
    void matricular_yaMatriculado_lanzaReglaNegocio() {
        when(cursoRepo.findById(10L)).thenReturn(Optional.of(curso));
        when(usuarioRepo.findById(3L)).thenReturn(Optional.of(alumno));
        when(matriculaRepo.existsByAlumnoIdAndCursoId(3L, 10L)).thenReturn(true);

        assertThrows(ReglaNegocioException.class, () -> service.matricular(10L, 3L));
        verify(matriculaRepo, never()).save(any());
    }

    @Test
    void desmatricular_ok_borraLaMatricula() {
        when(matriculaRepo.existsByAlumnoIdAndCursoId(3L, 10L)).thenReturn(true);

        service.desmatricular(10L, 3L);

        verify(matriculaRepo).deleteByAlumnoIdAndCursoId(3L, 10L);
    }

    @Test
    void desmatricular_sinMatricula_lanzaNoEncontrado() {
        when(matriculaRepo.existsByAlumnoIdAndCursoId(3L, 10L)).thenReturn(false);

        assertThrows(RecursoNoEncontradoException.class, () -> service.desmatricular(10L, 3L));
        verify(matriculaRepo, never()).deleteByAlumnoIdAndCursoId(any(), any());
    }
}
