# SIG-Churrinhos

Sistema de gestión interna de seguridad, stock, producción por lote y contabilidad de caja. El flujo activo combina una SPA React con una API Express y PostgreSQL mediante Prisma. El código en memoria proviene del PMV y todavía aporta datos al seed y cobertura a pruebas unitarias.

## Para orientarse

- Consultá los recorridos, las reglas y el estado verificado en [ARCHITECTURE.md](ARCHITECTURE.md).
- Usá [ROADMAP.md](ROADMAP.md) para el orden de trabajo propuesto y [TODO.md](TODO.md) para la evidencia y el criterio de cierre de cada pendiente.
- Revisá [DECISIONS.md](DECISIONS.md) antes de cambiar persistencia, autorización, unidades, fechas o reglas contables.
- Usá el [README](README.md) para preparar el entorno y G02, el caso CORE y N01–N06 del [Trabajo de Diploma v1.1](src/imports/SIG_Churrinhos.pdf) para contrastar requisitos. El [anexo de diagramas](src/imports/SIG_Churrinhos_Diagramas.pdf) y el [showcase técnico](docs/showcase.md#diagramas-del-pdf) ubican los artefactos. [docs/verification.md](docs/verification.md) conserva la aceptación histórica.

## Principios de desarrollo

- Priorizar código mantenible, modular, legible y eficiente.
- Evitar sobreingeniería y dependencias innecesarias.
- Respetar la arquitectura existente antes de proponer modificaciones.
- No duplicar funcionalidades que ya existen.
- Investigar las causas de los errores en lugar de ocultar sus síntomas.

## Flujo de trabajo

- Analizar el código relevante antes de modificarlo.
- Dividir tareas complejas en etapas verificables.
- Implementar cambios pequeños y coherentes.
- Ejecutar las pruebas correspondientes después de cada implementación.
- Informar qué archivos fueron modificados y por qué.
- Distinguir lo comprobado por inspección, lo ejecutado en esta sesión, los antecedentes y las propuestas.

## Autonomía

- Resolver problemas menores de manera autónoma.
- Proponer alternativas cuando existan decisiones arquitectónicas importantes.
- Solicitar autorización antes de realizar cambios destructivos.
- No eliminar funcionalidades existentes sin autorización.
- No revertir modificaciones realizadas por el usuario.
- No realizar commits ni push sin autorización.

## Seguridad

- No almacenar credenciales en el código.
- No acceder a archivos personales ajenos al proyecto.
- No introducir dependencias sin una justificación técnica.
- Preservar la autorización en el servidor. Para cambios de permisos, cotejar la navegación, los controles de pantalla y los endpoints con el mismo perfil.

## Comunicación

- Responder en español.
- Explicar las decisiones técnicas relevantes.
- Señalar riesgos, limitaciones y deuda técnica.
- Cuestionar constructivamente las propuestas del usuario cuando exista una alternativa superior.
- Mantener actualizada la documentación cuando cambie el funcionamiento del sistema.

## Entradas del sistema

| Cambio | Dónde empezar |
| --- | --- |
| Sesión, navegación y consultas React | [App.tsx](src/App.tsx), [catálogo de módulos](src/config/modules.ts), [adaptadores HTTP](src/application) |
| Usuarios, permisos, correo y auditoría | [Servidor de Seguridad](src/server/security), [dominio de Seguridad](src/domain/security.ts) |
| Inventario, recetas y lotes | [Rutas de Stock y Producción](src/server/stock/routes.ts), [escritura de existencias](src/server/stock/repository.ts), [ciclo del lote](src/server/stock/production.ts) |
| Caja, operaciones y balances | [Servidor de Contabilidad](src/server/accounting), [dominio contable](src/domain/accounting.ts) |
| Persistencia y carga inicial | [Esquema Prisma](prisma/schema.prisma), [migraciones](prisma/migrations), [seed aplicado a PostgreSQL](prisma/seed.ts) |

Reutilizá `postStock` y la transacción compartida con la operación de origen. Mantené la trazabilidad al anular y la versión de receta de los lotes históricos. Tratá los cambios en Prisma, la migración SQL y los contratos HTTP como partes del mismo flujo.

## Entorno y verificación

El [README](README.md#ejecutar-en-desarrollo) detalla el arranque desde una base local. Usá Node.js 22 LTS desde 22.12. El flujo por defecto es GNU/Linux. En Windows nativo, validá Node, npm y Docker Desktop en modo de contenedores Linux con el [script de PowerShell](scripts/setup-windows.ps1). En WSL, seguí el flujo de GNU/Linux. La API requiere PostgreSQL y usa SMTP para los flujos de correo. `npm ci` genera el cliente Prisma. `npm run dev` inicia Vite en `http://localhost:8443` y la API local en el puerto 3001. Si el puerto web está ocupado, usá `PORT=5173 npm run dev`. Usá el seed demo sobre una base de demostración.

```bash
npm run typecheck
npm test
npm run build
```

`npm start` sirve la API y el frontend compilado. Para cambios de persistencia, permisos o flujos transaccionales, comprobá también el recorrido relevante contra una base de prueba. `npm test` cubre el modelo heredado y el dominio contable. El plan mínimo de pruebas del PDF y las pruebas históricas indican qué reproducir con PostgreSQL, Mailpit y navegador.
