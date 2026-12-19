## syn_zombie.gd — Glitched enemy AI (Godot 4.3+)
## One script drives three archetypes through `kind`. Each runs a tiny state machine on top of
## three shared "glitch" layers that make them feel like corrupted code instead of walking meat:
##   1. HUNT    – steer toward the player (or a flank slot assigned by the Network Mind)
##   2. TWITCH  – perpendicular jitter re-rolled every ~0.1s (frame-skipping look)
##   3. SURGE   – random speed multiplier bursts (stalls 0.4x … sprints 2.2x)
##
## Scene: CharacterBody2D (group "enemies" is added in _ready) + CollisionShape2D + Sprite2D.
class_name SynZombie
extends CharacterBody2D

signal died(zombie: SynZombie)
signal glitch_ghost(from: Vector2, to: Vector2)       ## VFX hook: spawn an afterimage
signal shield_shattered(at: Vector2)
signal static_burst(at: Vector2, radius: float)

enum Kind { STUTTERER, BERSERKER, CRAWLER, NETWORK_MIND }
enum State { HUNT, TELEGRAPH, SHIELDED, FRENZY, STUNNED, DYING }

@export var kind: Kind = Kind.STUTTERER
@export var max_hp := 20.0
@export var base_speed := 120.0
@export var contact_damage := 8.0
@export var contact_range := 26.0

@export_group("Stutterer")
@export var blink_distance := 95.0
@export var blink_telegraph := 0.16

@export_group("Berserker")
@export var shield_reduction := 0.88
@export var shield_time := 4.0
@export var frenzy_time := 3.2
@export var frenzy_speed_mult := 4.0
@export var trigger_range := 150.0

@export_group("Crawler")
@export var static_radius := 90.0
@export var static_damage := 12.0

var hp: float
var state: State = State.HUNT
var is_dying := false
var shield_up := false
var flank_angle := NAN                               ## set by NetworkMind; NAN = no flanking
var target: Node2D

var _state_t := 0.0
var _blink_t := randf_range(0.6, 1.4)
var _blink_dir := Vector2.ZERO
var _surge_mult := 1.0
var _surge_t := 0.0
var _twitch_t := 0.0
var _twitch := Vector2.ZERO
var _knock := Vector2.ZERO
var _attack_cd := 0.0
var _speed_boost := 1.0
var _boost_t := 0.0
var _predict_sign := 1.0


func _ready() -> void:
	add_to_group("enemies")
	hp = max_hp
	target = get_tree().get_first_node_in_group("player")
	if kind == Kind.BERSERKER:
		_enter(State.SHIELDED, shield_time)
	elif kind == Kind.CRAWLER:
		base_speed *= 1.6


func _physics_process(delta: float) -> void:
	if is_dying or not is_instance_valid(target):
		return
	_attack_cd = maxf(_attack_cd - delta, 0.0)
	_state_t -= delta
	_boost_t = maxf(_boost_t - delta, 0.0)
	if _boost_t == 0.0:
		_speed_boost = 1.0

	var to_player := target.global_position - global_position
	var dist := to_player.length()
	var dir := _steer_dir(to_player, dist)

	_update_surge(delta)
	_update_twitch(delta, dir)
	_think(delta, dir, dist)               # <- subclasses (NetworkMind) override this

	_knock = _knock.move_toward(Vector2.ZERO, 2400.0 * delta)
	velocity += _knock
	move_and_slide()
	_contact_attack(dist)


# ───────────────────────── Steering layers ─────────────────────────
func _steer_dir(to_player: Vector2, dist: float) -> Vector2:
	# Network Mind flank order: head for a slot on a ring around the player
	if not is_nan(flank_angle) and dist > 180.0:
		var slot := target.global_position + Vector2.from_angle(flank_angle) * 230.0
		return (slot - global_position).normalized()

	# Berserkers run a *broken* predictive algorithm: they lead the target…
	# but the sign of the lead randomly flips, so they sometimes overshoot the wrong way.
	if kind == Kind.BERSERKER and "velocity" in target:
		var lead: Vector2 = target.velocity * 0.45 * _predict_sign
		return (target.global_position + lead - global_position).normalized()

	return to_player / maxf(dist, 0.001)


func _update_surge(delta: float) -> void:
	_surge_t -= delta
	if _surge_t <= 0.0:
		# Weighted pick: mostly normal, sometimes stalls, sometimes sprints
		var table := [0.4, 0.7, 1.0, 1.0, 1.4, 1.8, 2.2]
		_surge_mult = table[randi() % table.size()]
		_surge_t = randf_range(0.3, 1.1)
		_predict_sign = 1.0 if randf() > 0.25 else -1.0


func _update_twitch(delta: float, dir: Vector2) -> void:
	_twitch_t -= delta
	if _twitch_t <= 0.0:
		_twitch_t = randf_range(0.05, 0.12)
		_twitch = dir.orthogonal() * randf_range(-1.0, 1.0) * base_speed * 0.6


# ───────────────────────── Per-archetype logic ─────────────────────────
func _think(delta: float, dir: Vector2, dist: float) -> void:
	match kind:
		Kind.STUTTERER: _think_stutterer(delta, dir, dist)
		Kind.BERSERKER: _think_berserker(dir, dist)
		Kind.CRAWLER:   _think_crawler(dir)


func _think_stutterer(delta: float, dir: Vector2, dist: float) -> void:
	match state:
		State.HUNT:
			velocity = (dir * base_speed * _surge_mult + _twitch) * _speed_boost
			_blink_t -= delta
			if _blink_t <= 0.0 and dist > 120.0:
				_blink_dir = dir
				_enter(State.TELEGRAPH, blink_telegraph)   # sprite flickers during this
		State.TELEGRAPH:
			velocity = Vector2.ZERO
			if _state_t <= 0.0:
				_blink()
				_blink_t = randf_range(0.7, 1.5)
				_enter(State.HUNT)


func _blink() -> void:
	var from := global_position
	# move_and_collide so we can't teleport through walls
	move_and_collide(_blink_dir * blink_distance)
	glitch_ghost.emit(from, global_position)


func _think_berserker(dir: Vector2, dist: float) -> void:
	match state:
		State.SHIELDED:
			# Kinetic shield up, slow advance while "calculating"
			velocity = dir * base_speed * 0.55
			if dist < trigger_range or _state_t <= 0.0:
				shield_up = false
				shield_shattered.emit(global_position)
				_enter(State.FRENZY, frenzy_time)
		State.FRENZY:
			# Blind frenzy: fast, erratic weave
			var weave := dir.orthogonal() * sin(Time.get_ticks_msec() * 0.03) * 0.5
			velocity = (dir + weave).normalized() * base_speed * frenzy_speed_mult * 0.6
			contact_damage = 22.0
			if _state_t <= 0.0:
				_enter(State.STUNNED, 1.1)                 # overheated — free damage window
		State.STUNNED:
			velocity = Vector2.ZERO
			contact_damage = 8.0
			if _state_t <= 0.0:
				_enter(State.SHIELDED, shield_time)


func _think_crawler(dir: Vector2) -> void:
	# Pure hunter: erratic, very fast. Dies in a static EMP.
	velocity = (dir * base_speed * clampf(_surge_mult, 0.7, 1.8) + _twitch) * _speed_boost


# ───────────────────────── State helpers ─────────────────────────
func _enter(new_state: State, duration := 0.0) -> void:
	state = new_state
	_state_t = duration
	shield_up = (new_state == State.SHIELDED)


# ───────────────────────── Combat ─────────────────────────
func _contact_attack(dist: float) -> void:
	if _attack_cd > 0.0 or state == State.STUNNED:
		return
	if dist <= contact_range:
		target.take_damage(contact_damage, global_position)
		_attack_cd = 0.7


func apply_knockback(impulse: Vector2) -> void:
	_knock += impulse


func apply_speed_boost(mult: float, seconds: float) -> void:
	_speed_boost = mult
	_boost_t = seconds


## `from` lets us decide whether the frontal shield blocks a hit.
func take_damage(amount: float, from := Vector2.ZERO, _crit := false) -> void:
	if is_dying:
		return
	if shield_up:
		var facing := (target.global_position - global_position).normalized()
		var incoming := (from - global_position).normalized()
		if facing.dot(incoming) > 0.2:                      # hit landed on the shielded side
			amount *= (1.0 - shield_reduction)
	elif state == State.STUNNED:
		amount *= 1.5
	hp -= amount
	if hp <= 0.0:
		_die()


func _die() -> void:
	is_dying = true
	remove_from_group("enemies")
	if kind == Kind.CRAWLER:
		_static_burst()
	died.emit(self)
	queue_free()


func _static_burst() -> void:
	static_burst.emit(global_position, static_radius)
	if target.global_position.distance_to(global_position) <= static_radius:
		target.take_damage(static_damage, global_position)
		target.emp_slow_timer = 2.0                         # corrupted static slows NEXUS-7
	# Chain reaction: static also hurts neighbours
	for z in get_tree().get_nodes_in_group("enemies"):
		if z != self and z.global_position.distance_to(global_position) <= static_radius:
			z.take_damage(25.0, global_position)
