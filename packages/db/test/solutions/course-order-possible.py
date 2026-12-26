def course_order_possible(count, rules):
    left = set(range(count))
    while left:
        blocked = {course for course, before in rules if before in left}
        ready = left - blocked
        if not ready:
            return False
        left -= ready
    return True
