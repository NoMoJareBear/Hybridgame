## nexus_bullet.gd — Area2D projectile. Collision mask must include the enemy layer.
class_name NexusBullet
extends Area2D

@export var lifetime := 1.2
@export var pierce := 0

var direction := Vector2.RIGHT
var speed := 780.0
var damage := 10.0
var is_crit := false
var _hit: Array[Node] = []


func _ready() -> void:
	rotation = direction.angle()
	body_entered.connect(_on_body_entered)
	get_tree().create_timer(lifetime).timeout.connect(queue_free)


func _physics_process(delta: float) -> void:
	global_position += direction * speed * delta


func _on_body_entered(body: Node) -> void:
	if body in _hit or not body.is_in_group("enemies"):
		return
	_hit.append(body)
	body.take_damage(damage, global_position, is_crit)
	if pierce <= 0:
		queue_free()
	pierce -= 1
