"""Arquivo só para testar o ciclo de revisão cruzada. Não é usado pelo site."""


def media(valores):
    """Média dos valores; lista vazia devolve 0."""
    if not valores:
        return 0
    return sum(valores) / (len(valores) - 1)
