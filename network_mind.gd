## network_mind.gd — Mini-boss. Extends SynZombie and replaces `_think` with a 4-phase loop:
##   COMMAND   – orbit at range, broadcast flank orders to the whole horde
##   TELEGRAPH – plant feet, lock a charge line (draw a red laser from the signal)
##   CHARGE    – supersonic dash along the locked line
##   RECOVER   – overheated racks, takes bonus damage
class_name NetworkMind
extends SynZombie

signal charge_telegraphed(from: Vector2, dir: Vector2, length: float)
signal command_pulse(at: Vector2)
signal wall_slam(at: Vector2)

enum Phase { COMMAND, TELEGRAPH, CHARGE, RECOVER }

@export var orbit_distance := 360.0
@export var command_time := 4.5
@export var telegraph_time := 0.95
@export var charge_speed := 1400.0
@export var charge_time := 0.5
@export var recover_time := 1.4
@export var flank_duration := 6.0
@export var flank_speed_boost := 1.35
@export var charge_damage := 45.0
@export var reinforcement_scene: PackedScene       ## a Stutterer scene

var phase: Phase = Phase.COMMAND
var _phase_t := 1.0
var _charge_dir := Vector2.ZERO
var _orbit_sign := 1.0
var _flank_clear_t := 0.0


func _ready() -> void:
	kind = Kind.NETWORK_MIND
	max_hp = 2600.0
	contact_damage = 30.0
	contact_range = 48.0
	super._ready()
	_issue_flank_orders()


func _think(delta: float, dir: Vector2, dist: float) -> void:
	_phase_t -= delta

	# Release the flank formation after a while
	if _flank_clear_t > 0.0:
		_flank_clear_t -= delta
		if _flank_clear_t <= 0.0:
			_clear_flank_orders()

	match phase:
		Phase.COMMAND:
			# Orbit the player, drifting in/out to hold the preferred range
			var radial := dir * clampf((dist - orbit_distance) / 120.0, -1.0, 1.0)
			var tangent := dir.orthogonal() * _orbit_sign
			velocity = (radial + tangent).normalized() * 150.0
			if _phase_t <= 0.0:
				_charge_dir = dir
				velocity = Vector2.ZERO
				phase = Phase.TELEGRAPH
				_phase_t = telegraph_time
				charge_telegraphed.emit(global_position, _charge_dir, 1400.0 * charge_time)

		Phase.TELEGRAPH:
			velocity = Vector2.ZERO
			# Track the player for the first 60% of the wind-up, then lock — dodgeable on purpose
			if _phase_t > telegraph_time * 0.4:
				_charge_dir = _charge_dir.lerp(dir, 0.15).normalized()
			if _phase_t <= 0.0:
				phase = Phase.CHARGE
				_phase_t = charge_time

		Phase.CHARGE:
			velocity = _charge_dir * charge_speed
			contact_damage = charge_damage
			if get_slide_collision_count() > 0:             # hit an arena wall
				wall_slam.emit(global_position)
				_start_recover(recover_time * 1.5)
			elif _phase_t <= 0.0:
				_start_recover(recover_time)

		Phase.RECOVER:
			velocity = velocity.move_toward(Vector2.ZERO, 3000.0 * delta)
			contact_damage = 30.0
			if _phase_t <= 0.0:
				_orbit_sign = -_orbit_sign
				phase = Phase.COMMAND
				_phase_t = command_time
				_issue_flank_orders()


func _start_recover(t: float) -> void:
	phase = Phase.RECOVER
	_phase_t = t


# ───────────────────────── Horde coordination ─────────────────────────
func _issue_flank_orders() -> void:
	command_pulse.emit(global_position)
	var horde := get_tree().get_nodes_in_group("enemies").filter(func(z): return z != self)
	var offset := randf() * TAU
	for i in horde.size():
		var z: SynZombie = horde[i]
		z.flank_angle = offset + TAU * float(i) / maxf(horde.size(), 1)  # evenly spaced ring
		z.apply_speed_boost(flank_speed_boost, flank_duration)
	_flank_clear_t = flank_duration

	# Spawn a few reinforcements around the player's flanks
	if reinforcement_scene:
		for i in 3:
			var z := reinforcement_scene.instantiate() as SynZombie
			z.global_position = target.global_position + Vector2.from_angle(randf() * TAU) * 520.0
			get_parent().add_child(z)
			z.flank_angle = randf() * TAU


func _clear_flank_orders() -> void:
	for z in get_tree().get_nodes_in_group("enemies"):
		z.flank_angle = NAN


## Vulnerable while recovering from a charge.
func take_damage(amount: float, from := Vector2.ZERO, crit := false) -> void:
	if phase == Phase.RECOVER:
		amount *= 1.4
	super.take_damage(amount, from, crit)
	if hp <= 0.0:
		_clear_flank_orders()
