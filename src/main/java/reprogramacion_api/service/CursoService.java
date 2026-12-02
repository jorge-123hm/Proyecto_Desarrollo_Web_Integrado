package reprogramacion_api.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import reprogramacion_api.dto.request.ClaseRequest;
import reprogramacion_api.dto.request.CursoRequest;
import reprogramacion_api.dto.response.ClaseResponse;
import reprogramacion_api.dto.response.CursoResponse;
import reprogramacion_api.dto.response.UsuarioResponse;
import reprogramacion_api.exception.RecursoNoEncontradoException;
import reprogramacion_api.exception.ReglaNegocioException;
import reprogramacion_api.model.Clase;
import reprogramacion_api.model.Curso;
import reprogramacion_api.model.Matricula;
import reprogramacion_api.model.Usuario;
import reprogramacion_api.model.enums.Rol;
import reprogramacion_api.repository.ClaseRepository;
import reprogramacion_api.repository.CursoRepository;
import reprogramacion_api.repository.MatriculaRepository;
import reprogramacion_api.repository.UsuarioRepository;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

@Service
@RequiredArgsConstructor
public class CursoService {

    private final CursoRepository cursoRepo;
    private final UsuarioRepository usuarioRepo;
    private final MatriculaRepository matriculaRepo;
    private final ClaseRepository claseRepo;

    private static final ZoneId ZONA = ZoneId.of("America/Lima");
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    /** Horario de una clase, para detectar cruces */
    private record Franja(LocalDate fecha, LocalTime inicio, LocalTime fin) {
        boolean seCruzaCon(Franja otra) {
            return fecha.equals(otra.fecha) && inicio.isBefore(otra.fin) && otra.inicio.isBefore(fin);
        }
    }

    // ---------- CRUD de cursos ----------

    @Transactional(readOnly = true)
    public List<CursoResponse> listar(Long docenteId) {
        List<Curso> lista = (docenteId == null) ? cursoRepo.findAll() : cursoRepo.findByDocenteId(docenteId);
        return lista.stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public CursoResponse obtener(Long id) {
        return toResponse(buscarCurso(id));
    }

    @Transactional
    public CursoResponse crear(CursoRequest req) {
        Usuario docente = buscarDocente(req.docenteId());
        validarClases(req.clases(), List.of());   // antes de guardar: si algo falla, no se crea nada

        Curso guardado = cursoRepo.save(Curso.builder()
                .nombre(req.nombre())
                .seccion(req.seccion())
                .periodo(req.periodo())
                .docente(docente)
                .build());
        guardarClases(guardado, req.clases());
        return toResponse(guardado);
    }

    @Transactional
    public CursoResponse actualizar(Long id, CursoRequest req) {
        Curso c = buscarCurso(id);
        Usuario docente = buscarDocente(req.docenteId());
        if (hayClases(req.clases())) {
            validarClases(req.clases(), claseRepo.findByCursoId(id));   // también contra las ya existentes
        }

        c.setNombre(req.nombre());
        c.setSeccion(req.seccion());
        c.setPeriodo(req.periodo());
        c.setDocente(docente);
        Curso guardado = cursoRepo.save(c);
        guardarClases(guardado, req.clases());   // las clases existentes no se modifican
        return toResponse(guardado);
    }

    @Transactional
    public void eliminar(Long id) {
        Curso c = buscarCurso(id);
        matriculaRepo.deleteByCursoId(id);   // primero las matrículas del curso
        claseRepo.deleteByCursoId(id);       // y sus clases
        cursoRepo.delete(c);
        cursoRepo.flush();                   // si alguna clase ya tiene solicitudes de reprogramación, falla con 409
    }

    // ---------- Clases del curso ----------

    @Transactional(readOnly = true)
    public List<ClaseResponse> listarClases(Long cursoId) {
        buscarCurso(cursoId);
        return claseRepo.findByCursoId(cursoId).stream()
                .sorted(Comparator.comparing(Clase::getFechaOriginal).thenComparing(Clase::getHoraInicio))
                .map(ClaseResponse::from)
                .toList();
    }

    @Transactional
    public void eliminarClase(Long cursoId, Long claseId) {
        Clase clase = claseRepo.findById(claseId)
                .filter(c -> c.getCurso().getId().equals(cursoId))
                .orElseThrow(() -> new RecursoNoEncontradoException(
                        "La clase " + claseId + " no pertenece al curso " + cursoId));
        claseRepo.delete(clase);
        claseRepo.flush();   // si ya tiene solicitudes de reprogramación, falla con 409
    }

    // ---------- Matrículas ----------

    @Transactional(readOnly = true)
    public List<UsuarioResponse> listarAlumnos(Long cursoId) {
        buscarCurso(cursoId);
        return matriculaRepo.findByCursoId(cursoId).stream()
                .map(m -> UsuarioResponse.from(m.getAlumno()))
                .toList();
    }

    @Transactional
    public void matricular(Long cursoId, Long alumnoId) {
        Curso curso = buscarCurso(cursoId);
        Usuario alumno = usuarioRepo.findById(alumnoId)
                .orElseThrow(() -> new RecursoNoEncontradoException("Alumno no encontrado: " + alumnoId));

        if (alumno.getRol() != Rol.ALUMNO) {
            throw new ReglaNegocioException("El usuario indicado no tiene rol ALUMNO");
        }
        if (matriculaRepo.existsByAlumnoIdAndCursoId(alumnoId, cursoId)) {
            throw new ReglaNegocioException("El alumno ya está matriculado en este curso");
        }

        matriculaRepo.save(Matricula.builder().alumno(alumno).curso(curso).build());
    }

    @Transactional
    public void desmatricular(Long cursoId, Long alumnoId) {
        if (!matriculaRepo.existsByAlumnoIdAndCursoId(alumnoId, cursoId)) {
            throw new RecursoNoEncontradoException("El alumno no está matriculado en este curso");
        }
        matriculaRepo.deleteByAlumnoIdAndCursoId(alumnoId, cursoId);
    }

    // ---------- Auxiliares ----------

    private boolean hayClases(List<ClaseRequest> clases) {
        return clases != null && !clases.isEmpty();
    }

    /** Hora de inicio < hora de fin, fecha no pasada y sin cruces (entre sí ni con las existentes) */
    private void validarClases(List<ClaseRequest> nuevas, List<Clase> existentes) {
        if (!hayClases(nuevas)) return;

        List<Franja> franjas = new ArrayList<>();
        existentes.forEach(c -> franjas.add(new Franja(c.getFechaOriginal(), c.getHoraInicio(), c.getHoraFin())));
        LocalDate hoy = LocalDate.now(ZONA);

        for (ClaseRequest r : nuevas) {
            String dia = r.fecha().format(FECHA);
            if (!r.horaInicio().isBefore(r.horaFin())) {
                throw new ReglaNegocioException(
                        "En la clase del " + dia + " la hora de inicio debe ser anterior a la hora de fin");
            }
            if (r.fecha().isBefore(hoy)) {
                throw new ReglaNegocioException("La clase del " + dia + " no puede estar en el pasado");
            }
            Franja f = new Franja(r.fecha(), r.horaInicio(), r.horaFin());
            if (franjas.stream().anyMatch(f::seCruzaCon)) {
                throw new ReglaNegocioException("La clase del " + dia + " de " + r.horaInicio() + " a "
                        + r.horaFin() + " se cruza con otra clase del curso");
            }
            franjas.add(f);
        }
    }

    private void guardarClases(Curso curso, List<ClaseRequest> clases) {
        if (!hayClases(clases)) return;
        for (ClaseRequest r : clases) {
            String tema = (r.tema() == null || r.tema().isBlank()) ? null : r.tema().trim();
            claseRepo.save(Clase.builder()
                    .curso(curso)
                    .fechaOriginal(r.fecha())
                    .horaInicio(r.horaInicio())
                    .horaFin(r.horaFin())
                    .tema(tema)
                    .build());
        }
    }

    private Curso buscarCurso(Long id) {
        return cursoRepo.findById(id)
                .orElseThrow(() -> new RecursoNoEncontradoException("Curso no encontrado: " + id));
    }

    private Usuario buscarDocente(Long id) {
        Usuario u = usuarioRepo.findById(id)
                .orElseThrow(() -> new RecursoNoEncontradoException("Docente no encontrado: " + id));
        if (u.getRol() != Rol.DOCENTE) {
            throw new ReglaNegocioException("El usuario indicado no tiene rol DOCENTE");
        }
        return u;
    }

    private CursoResponse toResponse(Curso c) {
        Usuario d = c.getDocente();
        return new CursoResponse(c.getId(), c.getNombre(), c.getSeccion(), c.getPeriodo(),
                d.getId(), d.getNombres() + " " + d.getApellidos());
    }
}