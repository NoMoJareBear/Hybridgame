## player.gd — NEXUS-7 (Godot 4.3+)
## Scene layout:
##   Nexus7 (CharacterBody2D, group "player")
##   ├─ CollisionShape2D
##   ├─ Sprite2D / AnimatedSprite2D
##   └─ Muzzle (Marker2D)  <- offset ~ (18, 0)
##
## Input Map actions required: move_left / move_right / move_up / move_down / dash
## (keyboard fallback for desktop testing — mobile uses the VirtualJoystick).
class_name Nexus7
extends CharacterBody2D

signal hp_changed(hp: float, max_hp: float)
signal dash_started(cooldown: float)
signal emp_fired(radius: float)
signal died

@export_group("Movement")
@export var move_speed := 260.0
@export var acceleration := 18.0               ## higher = snappier (exp smoothing)
@export var dash_speed := 950.0
@export var dash_time := 0.18
@export var dash_cooldown := 4.0

@export_group("Combat")
@export var max_hp := 100.0
@export var bullet_scene: PackedScene
@export var base_damage := 10.0
@export var fire_interval := 0.14
@export var target_range := 520.0
@export var bullet_speed := 780.0
@export var crit_chance := 0.05
@export var emp_radius := 170.0
@export var emp_damage := 40.0
@export var emp_knockback := 700.0

@export_group("Refs")
@export var joystick_path: NodePath

var hp: float
var damage_mult := 1.0                          ## chipset upgrades modify these
var fire_rate_mult := 1.0
var emp_slow_timer := 0.0                       ## set by Crawler static bursts

var _dash_timer := 0.0
var _dash_cd := 0.0
var _dash_dir := Vector2.RIGHT
var _fire_cd := 0.0
var _iframes := 0.0
var _aim := Vector2.RIGHT
var _target: Node2D

@onready var _joystick: VirtualJoystick = get_node_or_null(joystick_path)
@onready var _muzzle: Marker2D = $Muzzle


func _ready() -> void:
	add_to_group("player")
	hp = max_hp
	hp_changed.emit(hp, max_hp)


func _physics_process(delta: float) -> void:
	_fire_cd = maxf(_fire_cd - delta, 0.0)
	_dash_cd = maxf(_dash_cd - delta, 0.0)
	_iframes = maxf(_iframes - delta, 0.0)
	emp_slow_timer = maxf(emp_slow_timer - delta, 0.0)

	_move(delta)
	_acquire_target()
	_auto_fire()


# ───────────────────────── Movement ─────────────────────────
func _read_input() -> Vector2:
	if _joystick and _joystick.output != Vector2.ZERO:
		return _joystick.output
	return Input.get_vector("move_left", "move_right", "move_up", "move_down")


func _move(delta: float) -> void:
	var input := _read_input()

	if _dash_timer > 0.0:
		_dash_timer -= delta
		velocity = _dash_dir * dash_speed
	else:
		var speed := move_speed * (0.55 if emp_slow_timer > 0.0 else 1.0)
		# exponential smoothing = frame-rate independent, feels "servo-tight"
		velocity = velocity.lerp(input * speed, 1.0 - exp(-acceleration * delta))

	move_and_slide()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("dash"):
		try_dash()
	# Double-tap anywhere on the right half of a touchscreen
	elif event is InputEventScreenTouch and event.pressed and event.double_tap \
			and event.position.x > get_viewport_rect().size.x * 0.5:
		try_dash()


## Wire your on-screen DASH button's `pressed` signal straight to this.
func try_dash() -> void:
	if _dash_cd > 0.0 or _dash_timer > 0.0:
		return
	var input := _read_input()
	_dash_dir = input.normalized() if input.length() > 0.2 else _aim
	_dash_timer = dash_time
	_dash_cd = dash_cooldown
	_iframes = dash_time + 0.12                  # invulnerable through the dash
	dash_started.emit(dash_cooldown)
	_emp_burst()


func _emp_burst() -> void:
	emp_fired.emit(emp_radius)
	for z in get_tree().get_nodes_in_group("enemies"):
		var off: Vector2 = z.global_position - global_position
		if off.length() <= emp_radius + 16.0:
			z.take_damage(emp_damage * damage_mult, global_position, true)
			if z.has_method("apply_knockback"):
				z.apply_knockback(off.normalized() * emp_knockback)


# ───────────────────────── Auto-targeting ─────────────────────────
func _acquire_target() -> void:
	var best: Node2D = null
	var best_d2 := target_range * target_range
	for z in get_tree().get_nodes_in_group("enemies"):
		if not is_instance_valid(z) or z.is_dying:
			continue
		var d2 := global_position.distance_squared_to(z.global_position)
		# Slight bias: crawlers (about to explode in your face) are top priority.
		if z.kind == SynZombie.Kind.CRAWLER:
			d2 *= 0.6
		if d2 < best_d2:
			best_d2 = d2
			best = z
	_target = best
	if _target:
		_aim = (_target.global_position - global_position).normalized()
	elif velocity.length() > 10.0:
		_aim = velocity.normalized()             # no threats: face movement direction
	rotation = lerp_angle(rotation, _aim.angle(), 1.0 - exp(-20.0 * get_physics_process_delta_time()))


func _auto_fire() -> void:
	if _target == null or _fire_cd > 0.0 or bullet_scene == null:
		return
	_fire_cd = fire_interval / fire_rate_mult

	var b := bullet_scene.instantiate() as NexusBullet
	var crit := randf() < crit_chance
	b.global_position = _muzzle.global_position
	b.direction = _aim.rotated(randf_range(-0.025, 0.025))   # tiny servo jitter
	b.speed = bullet_speed
	b.damage = base_damage * damage_mult * (2.5 if crit else 1.0)
	b.is_crit = crit
	get_tree().current_scene.add_child(b)


# ───────────────────────── Damage ─────────────────────────
func take_damage(amount: float, _from := Vector2.ZERO) -> void:
	if _iframes > 0.0 or hp <= 0.0:
		return
	hp = maxf(hp - amount, 0.0)
	_iframes = 0.6
	hp_changed.emit(hp, max_hp)
	if hp <= 0.0:
		died.emit()


func heal(amount: float) -> void:
	hp = minf(hp + amount, max_hp)
	hp_changed.emit(hp, max_hp)
