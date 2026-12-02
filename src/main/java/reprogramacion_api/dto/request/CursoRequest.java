package reprogramacion_api.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public record CursoRequest(
        @NotBlank @Size(max = 150) String nombre,
        @NotBlank @Size(max = 20) String seccion,
        @NotBlank @Size(max = 20) String periodo,
        @NotNull Long docenteId,
        /** Clases nuevas que se guardan junto con el curso (opcional) */
        @Valid @Size(max = 100) List<ClaseRequest> clases) {
}