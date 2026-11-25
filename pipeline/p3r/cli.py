"""CLI entry point for the p3r pipeline."""

import typer

app = typer.Typer(
    name="p3r",
    help="Persona 3 Reload Camp Menu pipeline CLI.",
    no_args_is_help=True,
)

footage_app = typer.Typer(help="Manage reference footage and extract frames.", no_args_is_help=True)
inventory_app = typer.Typer(help="Inspect and validate screen asset inventory.", no_args_is_help=True)
timeline_app = typer.Typer(help="Analyze and validate footage timelines.", no_args_is_help=True)
extract_app = typer.Typer(help="Run bulk asset extraction.", no_args_is_help=True)
gen_app = typer.Typer(help="Generate TypeScript modules and provenance.", invoke_without_command=True)
shaders_app = typer.Typer(help="Decompile game shader bytecode.", no_args_is_help=True)
measure_app = typer.Typer(help="Calibrate and compute footage measurements.", no_args_is_help=True)
verify_app = typer.Typer(help="Verify rendered frames and animation timing.", no_args_is_help=True)
audio_app = typer.Typer(help="Decode and verify game audio cues.", no_args_is_help=True)
report_app = typer.Typer(help="Build visual and verification reports.", no_args_is_help=True)


@gen_app.callback()
def gen_callback(ctx: typer.Context) -> None:
    """Generate TypeScript data modules under src/generated/."""
    if ctx.invoked_subcommand is None:
        typer.echo(ctx.get_help())


app.add_typer(footage_app, name="footage")
app.add_typer(inventory_app, name="inventory")
app.add_typer(timeline_app, name="timeline")
app.add_typer(extract_app, name="extract")
app.add_typer(gen_app, name="gen")
app.add_typer(shaders_app, name="shaders")
app.add_typer(measure_app, name="measure")
app.add_typer(verify_app, name="verify")
app.add_typer(audio_app, name="audio")
app.add_typer(report_app, name="report")
